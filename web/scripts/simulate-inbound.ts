// Offline driver for the Phase 3 citizen loop. Constructs normalized inbound
// messages and runs them through the real intake pipeline against live Supabase,
// with WhatsApp + Sarvam stubbed (no credentials needed). Voice messages carry a
// `simulated` ASR result so we can exercise confidence thresholds deterministically.
//
// Run: npm run simulate
// It ADDS tickets to the database (on top of seed). Reset with: npm run reset && npm run seed
//
// Verifies: voice -> ticket + ID confirmation, low-confidence -> needs_review,
// text categorisation, unsupported media rejected, 10-min follow-up attaches,
// >120s voice flagged truncated.

import "./env";
import { client } from "@/db";
import { handleInbound } from "@/lib/intake";
import type { NormalizedInbound } from "@/lib/whatsapp/types";

// Per-run salt so re-running within the 10-min follow-up window still gets
// fresh numbers (deterministic numbers would attach to the prior run's tickets).
const RUN = Math.floor(Math.random() * 900 + 100);
let n = 0;
function phone(): string {
  n += 1;
  return `+9199${RUN}${String(100000 + n)}`;
}

function voice(
  from: string,
  transcript: string,
  confidence: number,
  durationSeconds = 20,
): NormalizedInbound {
  return {
    messageId: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    from,
    timestamp: new Date(),
    kind: "voice",
    media: { id: `sim-media-${n}`, mimeType: "audio/ogg", durationSeconds },
    simulated: { transcript, confidence, language: "ta" },
  };
}

function text(from: string, body: string): NormalizedInbound {
  return {
    messageId: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    from,
    timestamp: new Date(),
    kind: "text",
    text: body,
  };
}

function image(from: string): NormalizedInbound {
  return {
    messageId: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    from,
    timestamp: new Date(),
    kind: "unsupported",
    unsupportedType: "image",
  };
}

async function run(label: string, msg: NormalizedInbound) {
  const outcome = await handleInbound(msg);
  console.log(`\n=== ${label} ===`);
  console.log(JSON.stringify(outcome));
}

async function main() {
  console.log("Simulating inbound WhatsApp messages (offline)...");

  // 1) New voice, water, confident -> created, categorised water, not review.
  await run(
    "voice / water / confident",
    voice(phone(), "எங்க தெருவுல மூணு நாளா தண்ணீர் வரலை", 0.9),
  );

  // 2) New voice, drainage, low confidence -> needs_review.
  await run(
    "voice / drainage / low confidence",
    voice(phone(), "சாக்கடை அடைச்சு தண்ணீர் தேங்குது", 0.4),
  );

  // 3) New text, electricity keyword -> categorised electricity.
  await run("text / electricity", text(phone(), "மின்சாரம் அடிக்கடி போயிடுது"));

  // 4) Unsupported media -> rejected, no ticket.
  await run("image / unsupported", image(phone()));

  // 5) Follow-up: same number, second message within the window -> attached.
  const repeat = phone();
  await run("follow-up: first (voice)", voice(repeat, "ரோட்டுல பெரிய பள்ளம்", 0.9));
  await run("follow-up: second (text, within 10 min)", text(repeat, "விபத்து ஆகுது உடனடியா சரி பண்ணுங்க"));

  // 6) Long voice (>120s) -> truncated + needs_review.
  await run(
    "voice / truncated (>120s)",
    voice(phone(), "தண்ணீர் டேங்க் நிறைய நாளா சுத்தம் பண்ணலை", 0.9, 200),
  );

  console.log("\nDone. Open the dashboard to see the new tickets.");
  await client.end();
}

main().catch(async (err) => {
  console.error("Simulation failed:", err);
  await client.end();
  process.exit(1);
});
