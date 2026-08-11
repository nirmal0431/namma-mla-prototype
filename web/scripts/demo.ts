// Path A live-demo driver — the controlled laptop demo (no live WhatsApp).
//
// Runs the five money-shot beats of the pitch in order, pausing for Enter
// between each so you control the pace on stage. Drive the CITIZEN side here;
// show the STAFF side in the dashboard (npm run dev) and refresh it between
// beats. Every citizen-facing message prints as [whatsapp:offline] -> ... so
// the room sees exactly what the citizen's phone would receive.
//
//   1. Dedup      — a new water report folds into the 42-ticket cluster (42→43)
//   2. Status     — the citizen FORWARDS the receipt to check status (no typing)
//   3. Emergency  — life-safety text routes to 108/112, no ticket
//   4. Demo gate  — a real grievance from an outsider is refused to 1100, no ticket
//   5. Auto-update— staff resolve an issue; every linked citizen is messaged
//
// Setup first (clean seeded state, 42-ticket Gandhi Nagar water cluster):
//   npm run reset && npm run seed
// Then:  npm run demo         (Enter between beats)
//        npm run demo -- --auto   (no pauses; for a dry run / CI)

import "./env";
import readline from "node:readline";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, client } from "@/db";
import { issues, tickets } from "@/db/schema";
import { handleInbound } from "@/lib/intake";
import { applyIssueStatus } from "@/lib/status";
import * as t from "@/lib/templates";
import type { NormalizedInbound } from "@/lib/whatsapp/types";

const AUTO = process.argv.includes("--auto");
const RUN = Math.floor(Math.random() * 900 + 100);
let seq = 0;
const phone = () => `+9198${RUN}${String(100000 + ++seq)}`;

function pause(label: string): Promise<void> {
  if (AUTO) return Promise.resolve();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl.question(`\n${label}\n  [ Enter ▶ ] `, () => { rl.close(); res(); }));
}

function say(line: string) {
  console.log(`\n🗣  ${line}`);
}
function beat(n: number, title: string) {
  console.log(`\n${"─".repeat(64)}\n  BEAT ${n} — ${title}\n${"─".repeat(64)}`);
}

function voice(from: string, transcript: string, ward?: string): NormalizedInbound {
  return {
    messageId: `demo-${Date.now()}-${seq}`,
    from,
    timestamp: new Date(),
    kind: "voice",
    media: { id: `demo-media-${seq}`, mimeType: "audio/ogg", durationSeconds: 18 },
    simulated: { transcript, confidence: 0.9, language: "ta" },
    ward,
  };
}
function text(from: string, body: string, ward?: string): NormalizedInbound {
  return { messageId: `demo-${Date.now()}-${seq}`, from, timestamp: new Date(), kind: "text", text: body, ward };
}

async function waterClusterCount(): Promise<number> {
  const rows = await db.select({ c: issues.reportCount }).from(issues).where(eq(issues.category, "water"));
  return Math.max(0, ...rows.map((r) => r.c));
}

async function main() {
  console.log("\n============  NAMMA MLA — LIVE DEMO (Path A)  ============");
  console.log("Citizen side runs here; show the staff dashboard on screen and refresh between beats.");

  const seeded = await waterClusterCount();
  if (seeded < 10) {
    console.log(`\n⚠  The seeded water cluster looks missing (max water report_count = ${seeded}).`);
    console.log("   Run  npm run reset && npm run seed  first, then re-run the demo.\n");
    await client.end();
    return;
  }

  // 1) DEDUP -------------------------------------------------------------
  await pause("Beat 1 — a citizen in Gandhi Nagar sends a Tamil voice note about water.");
  beat(1, "Twenty reports become one");
  say("“There's been no water on our street for three days.” — sent as a Tamil voice note.");
  const before = await waterClusterCount();
  const citizen = phone();
  const r1 = await handleInbound(voice(citizen, "எங்க தெருவுல மூணு நாளா தண்ணீர் வரலை", "ward_1"));
  const code = r1.action === "created" ? r1.referenceCode : "";
  const after = await waterClusterCount();
  console.log(`\n   → She gets receipt ${code}. On the dashboard it did NOT add a new row —`);
  console.log(`     it folded into the existing Gandhi Nagar water issue:  ${before} → ${after} reports.`);
  say("Staff handle this once, not forty-three times. (Refresh the dashboard — the count ticked up.)");

  // 2) STATUS CHECK BY FORWARD ------------------------------------------
  await pause("Beat 2 — she wants to check status. She does NOT type — she forwards the receipt.");
  beat(2, "Checking status without typing");
  say("She long-presses our receipt and forwards it back. No typing, no app.");
  await handleInbound(text(citizen, t.confirmation(code))); // forwarding the receipt = its text, incl. the code
  say("She gets the current status in Tamil. A wrong-digit re-type could never happen — she never typed.");

  // 3) EMERGENCY --------------------------------------------------------
  await pause("Beat 3 — someone sends a medical emergency to the number.");
  beat(3, "A grievance bot must never stand between someone and help");
  say("“My father has collapsed, we need an ambulance.”");
  await handleInbound(text(phone(), "என் அப்பாவுக்கு மயக்கம், ஆம்புலன்ஸ் வேணும்"));
  say("No ticket is created — it points straight to 108 / 112. Safety wins over everything.");

  // 4) DEMO GATE --------------------------------------------------------
  await pause("Beat 4 — a real citizen (not our presenter) sends a genuine grievance to the demo number.");
  beat(4, "The demo number refuses real grievances");
  process.env.DEMO_ALLOWLIST = "+910000000000"; // gate ON: only this number may create tickets
  say("A stranger messages the demo line with a real problem.");
  await handleInbound(text(phone(), "எங்க பகுதியில தெரு விளக்கு எரியலை"));
  delete process.env.DEMO_ALLOWLIST;
  say("It creates NO ticket and redirects to CM Helpline 1100. We never manufacture disappointment.");

  // 5) AUTO STATUS-UPDATE FAN-OUT ---------------------------------------
  await pause("Beat 5 — staff resolve an issue in one tap. Watch every citizen get told.");
  beat(5, "One tap updates everyone — staff write nothing");
  const [roads] = await db
    .select()
    .from(issues)
    .where(and(eq(issues.category, "roads"), eq(issues.ward, "ward_2")))
    .orderBy(desc(issues.reportCount))
    .limit(1);
  if (roads) {
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(tickets)
      .where(eq(tickets.issueId, roads.id));
    say(`Staff mark the Thendral... — the ${roads.ward} roads issue — resolved. One tap.`);
    await applyIssueStatus(roads.id, "resolved", null, "staff");
    console.log(`\n   → ${n} citizens on that one issue were each messaged in Tamil, automatically.`);
  }
  say("That is the whole pitch: the office does the work; this makes it visible, countable, and yours.");

  console.log("\n============  END OF DEMO  ============");
  console.log("Reset for the next run:  npm run reset && npm run seed\n");
  await client.end();
}

main().catch(async (err) => {
  console.error("Demo failed:", err);
  await client.end();
  process.exit(1);
});
