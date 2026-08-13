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
// >120s voice flagged truncated, photo+caption -> ticket with attachment, bare
// photo -> needs-review Other, photo follow-up attaches.

import "./env";
import { eq } from "drizzle-orm";
import { db, client } from "@/db";
import { issues, tickets } from "@/db/schema";
import { handleInbound } from "@/lib/intake";
import { applyIssueStatus } from "@/lib/status";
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
  ward?: string,
): NormalizedInbound {
  return {
    messageId: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    from,
    timestamp: new Date(),
    kind: "voice",
    media: { id: `sim-media-${n}`, mimeType: "audio/ogg", durationSeconds },
    simulated: { transcript, confidence, language: "ta" },
    ward,
  };
}

function text(from: string, body: string, ward?: string): NormalizedInbound {
  return {
    messageId: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    from,
    timestamp: new Date(),
    kind: "text",
    text: body,
    ward,
  };
}

// A photo. `caption` (optional) is the grievance text; a captionless photo is a
// "bare photo" that lands as a needs-review Other ticket. Offline, the media is
// stored as a stub:// placeholder (no bytes needed).
function image(from: string, caption?: string, ward?: string): NormalizedInbound {
  return {
    messageId: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    from,
    timestamp: new Date(),
    kind: "image",
    text: caption,
    media: { id: `sim-media-${n}`, mimeType: "image/jpeg" },
    ward,
  };
}

function unsupported(from: string, type: string): NormalizedInbound {
  return {
    messageId: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    from,
    timestamp: new Date(),
    kind: "unsupported",
    unsupportedType: type,
  };
}

async function run(label: string, msg: NormalizedInbound) {
  // Header first, so the [whatsapp:offline] sends emitted inside handleInbound
  // group under their own scenario instead of the previous one.
  console.log(`\n=== ${label} ===`);
  const outcome = await handleInbound(msg);
  console.log(`-> ${JSON.stringify(outcome)}`);
  return outcome;
}

// Report count of the seeded big water cluster (water / ward_1), so the dedup
// fold is visible on the console.
async function waterClusterCount(): Promise<number> {
  const rows = await db
    .select({ count: issues.reportCount })
    .from(issues)
    .where(eq(issues.category, "water"));
  return Math.max(0, ...rows.map((r) => r.count));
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

  // 4) Unsupported media (video/document/etc) -> rejected, no ticket.
  await run("video / unsupported", unsupported(phone(), "video"));

  // 4b) Photo WITH caption -> a real grievance (categorised from the caption)
  //     plus a stored image attachment.
  await run(
    "image + caption / roads -> ticket with photo",
    image(phone(), "ரோட்டுல பெரிய பள்ளம் இருக்கு", "ward_2"),
  );

  // 4c) BARE photo (no caption) -> needs-review Other ticket (staff open the
  //     photo to triage); still gets an ID + confirmation.
  await run("bare image / no caption -> needs-review Other", image(phone()));

  // 4d) Photo follow-up: a citizen files by voice, then sends a photo within the
  //     window -> the photo attaches to the existing ticket (no new ID).
  const withPhoto = phone();
  await run("photo follow-up: first (voice)", voice(withPhoto, "தெரு விளக்கு எரியலை", 0.9));
  await run(
    "photo follow-up: second (image within 10 min) -> attaches",
    image(withPhoto, "இந்த விளக்குதான்"),
  );

  // 5) Follow-up: same number, second message within the window -> attached.
  const repeat = phone();
  await run("follow-up: first (voice)", voice(repeat, "ரோட்டுல பெரிய பள்ளம்", 0.9));
  await run("follow-up: second (text, within 10 min)", text(repeat, "விபத்து ஆகுது உடனடியா சரி பண்ணுங்க"));

  // 6) Long voice (>120s) -> truncated + needs_review.
  await run(
    "voice / truncated (>120s)",
    voice(phone(), "தண்ணீர் டேங்க் நிறைய நாளா சுத்தம் பண்ணலை", 0.9, 200),
  );

  // ----- Phase 4 -----------------------------------------------------------

  // 7) DEDUP: a new water report in Gandhi Nagar (ward_1) folds into the seeded
  //    42-ticket cluster instead of spawning its own Issue. Count goes up by 1.
  const before = await waterClusterCount();
  const dup = await run(
    "dedup: water / ward_1 -> folds into big cluster",
    voice(phone(), "எங்க தெருவுல இன்னும் தண்ணீர் வரலை", 0.9, 20, "ward_1"),
  );
  const after = await waterClusterCount();
  console.log(
    `water cluster report_count: ${before} -> ${after} (folded=${dup.action === "created" ? dup.folded : "n/a"})`,
  );

  // 8) STATUS CHECK: a citizen files, then sends their ID back to check status.
  const checker = phone();
  const filed = await run(
    "status-check setup: new electricity ticket",
    text(checker, "மின்சாரம் அடிக்கடி போகுது"),
  );
  if (filed.action === "created") {
    await run(
      "status check: citizen sends the ID back",
      text(checker, `என் புகார் ${filed.referenceCode} நிலை என்ன?`),
    );
  }

  // 9) STATUS CHECK: an unknown ID -> Tamil not-found reply.
  await run("status check: unknown ID", text(phone(), "TN-9999"));

  // 10) AUTO-UPDATE: staff move a ticket's Issue to in_progress and the citizen
  //     gets a fixed Tamil status message (see the [whatsapp:offline] log below).
  //     Uses certificates/ward_4 — no open seed cluster there, so the ticket
  //     stays a standalone `received` Issue and the transition is a real change.
  const notifyMe = phone();
  const forUpdate = await run(
    "auto-update setup: new certificates ticket",
    text(notifyMe, "பட்டா மாறுதல் இன்னும் ஆகலை", "ward_4"),
  );
  if (forUpdate.action === "created") {
    const [tk] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.referenceCode, forUpdate.referenceCode));
    if (tk?.issueId) {
      console.log("\n=== auto-update: staff set Issue -> in_progress ===");
      await applyIssueStatus(tk.issueId, "in_progress", null, "staff");
    }
  }

  // ----- Phase 5: safety + hardening --------------------------------------

  // 11) EMERGENCY: life-safety language -> emergency-services reply, NO ticket.
  await run(
    "emergency: medical -> 108/112, no ticket",
    text(phone(), "என் அப்பாவுக்கு மயக்கம், ஆம்புலன்ஸ் வேணும்"),
  );

  // 12) NON-GRIEVANCE: a bare greeting -> one Tamil nudge, no ticket.
  await run("non-grievance: bare greeting -> nudge, no ticket", text(phone(), "வணக்கம்"));

  // 13) DEMO GATE: with an allowlist set, a real grievance from a number NOT on
  //     it is refused and pointed to CM Helpline 1100 — no ticket. (The gate is
  //     off by default so the scenarios above still create tickets.)
  process.env.DEMO_ALLOWLIST = "+919900000001";
  await run(
    "demo gate: real grievance from non-allowlisted number -> refused",
    text(phone(), "எங்க தெருவுல தண்ணீர் வரலை"),
  );
  //     ...while an allowlisted presenter number still creates a ticket.
  await run(
    "demo gate: allowlisted number still creates a ticket",
    text("+919900000001", "மின்சாரம் அடிக்கடி போகுது", "ward_1"),
  );
  delete process.env.DEMO_ALLOWLIST;

  // 14) RESOLVED -> NEW: a reply to a RESOLVED ticket is a new problem, so it
  //     opens a fresh ticket instead of attaching to the finished one.
  const rFrom = phone();
  const firstTicket = await run(
    "resolved->new: first ticket (electricity)",
    text(rFrom, "மின்சாரம் பிரச்சினை", "ward_3"),
  );
  if (firstTicket.action === "created") {
    const [tk] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.referenceCode, firstTicket.referenceCode));
    if (tk?.issueId) {
      console.log("\n=== resolved->new: staff resolve the first ticket ===");
      await applyIssueStatus(tk.issueId, "resolved", null, "staff");
    }
    const secondTicket = await run(
      "resolved->new: same number sends a NEW problem within the window",
      text(rFrom, "ரோட்டுல பெரிய பள்ளம்", "ward_3"),
    );
    const isNew =
      secondTicket.action === "created" &&
      secondTicket.referenceCode !== firstTicket.referenceCode;
    console.log(
      `first=${firstTicket.referenceCode} second=${
        secondTicket.action === "created" ? secondTicket.referenceCode : secondTicket.action
      } -> ${isNew ? "NEW ticket (correct)" : "attached/other"}`,
    );
  }

  console.log("\nDone. Open the dashboard to see the new tickets.");
  await client.end();
}

main().catch(async (err) => {
  console.error("Simulation failed:", err);
  await client.end();
  process.exit(1);
});
