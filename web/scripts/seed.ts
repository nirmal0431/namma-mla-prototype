// Seed script — generates realistic demo data for the prototype pitch.
//
// ~60 tickets across 4 wards and 8 categories, with deliberate duplicate
// clusters so the merge feature has something to show:
//   - one BIG cluster: 40+ water reports in one ward, merged into one Issue
//   - two smaller clusters (roads, drainage)
//   - the rest are standalone Issues (one ticket each)
//
// Run with: npm run seed
// Reset first if data already exists: npm run reset
//
// The counter is NOT touched here beyond normal allocation, so reference codes
// keep advancing across reseeds and are never reused.

import "./env";
import { db, client } from "@/db";
import {
  citizens,
  issues,
  tickets,
  statusEvents,
} from "@/db/schema";
import { nextReferenceCode } from "@/lib/reference-code";
import type { Status, Urgency } from "@/lib/reference";

// Small deterministic pools of realistic Tamil grievance text per category.
const SAMPLE_TEXT: Record<string, string[]> = {
  water: [
    "எங்க தெருவுல மூணு நாளா தண்ணீர் வரலை",
    "குடிநீர் குழாய் உடைஞ்சு தண்ணீர் வீணா போகுது",
    "தண்ணீர் டேங்க் நிறைய நாளா சுத்தம் பண்ணலை",
    "காலைல ரெண்டு மணி நேரம் மட்டும்தான் தண்ணீர் விடுறாங்க",
  ],
  electricity: [
    "தெரு விளக்கு ஒரு வாரமா எரியலை",
    "மின்சாரம் அடிக்கடி போயிடுது",
    "மின்கம்பம் சாஞ்சு ஆபத்தா இருக்கு",
  ],
  roads: [
    "ரோட்டுல பெரிய பள்ளம் விபத்து ஆகுது",
    "சாலை போட்டு ரொம்ப நாளாச்சு பழுதாயிடுச்சு",
    "ரோடு தார் போடலை மழைக்கு சேறு",
  ],
  drainage: [
    "சாக்கடை அடைச்சு தண்ணீர் தேங்குது",
    "கழிவுநீர் ரோட்டுல ஓடுது நாத்தம் அடிக்குது",
    "குப்பை அள்ள யாரும் வரலை",
  ],
  ration: [
    "ரேஷன் கடையில அரிசி கொடுக்கலை",
    "ஸ்மார்ட் கார்டு வேலை செய்யலை",
  ],
  pension: [
    "முதியோர் ஓய்வூதியம் மூணு மாசமா வரலை",
    "விதவை பென்ஷன் நிறுத்திட்டாங்க",
  ],
  certificates: [
    "பட்டா மாறுதல் பண்ணி ரொம்ப நாளாச்சு",
    "வருமான சான்றிதழ் கிடைக்கலை",
  ],
  other: [
    "பஸ் நிறுத்தம் மாத்திடாங்க தெரியலை",
    "பூங்கா பராமரிப்பு இல்லை",
  ],
};

// Staff-facing English summary (the loud line on each row). Kept separate from
// the Tamil transcript: staff scan the English summary, the citizen's actual
// words live in the ticket transcript. One realistic line per category, rotated
// so the same category in two wards reads differently. Previously this was a
// placeholder ("water issue in ward_1"), which looked like debug data.
const SUMMARY_EN: Record<string, string[]> = {
  water: [
    "No water supply for 3 days on the whole street",
    "Broken pipe leaking, water running to waste",
    "Overhead tank not cleaned in months",
    "Water released only two hours in the morning",
  ],
  electricity: [
    "Street light out for a week, corner dark after 7pm",
    "Frequent power cuts through the day",
    "Leaning electric pole, looks dangerous",
  ],
  roads: [
    "Deep pothole near the bus stop causing accidents",
    "Road badly damaged, not laid in a long time",
    "Untarred road turns to slush when it rains",
  ],
  drainage: [
    "Drain blocked, water stagnating on the road",
    "Sewage running onto the road, bad smell near the school",
    "Garbage not collected for days",
  ],
  ration: [
    "Ration shop not giving rice this month",
    "Smart card not working at the PDS counter",
  ],
  pension: [
    "Old age pension not credited for three months",
    "Widow pension stopped without notice",
  ],
  certificates: [
    "Patta transfer pending at the taluk office for weeks",
    "Income certificate application not issued",
  ],
  other: [
    "Bus stop relocated without any notice",
    "No upkeep of the local park",
  ],
};

const summaryCounter: Record<string, number> = {};
function pickSummary(category: string): string {
  const pool = SUMMARY_EN[category] ?? SUMMARY_EN.other;
  const i = summaryCounter[category] ?? 0;
  summaryCounter[category] = i + 1;
  return pool[i % pool.length];
}

let phoneCounter = 900000000;
function nextPhone(): string {
  phoneCounter += 1;
  return `+9198${phoneCounter}`;
}

function pick<T>(arr: readonly T[], i: number): T {
  return arr[i % arr.length];
}

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000);
}

async function createCitizen() {
  const [c] = await db
    .insert(citizens)
    .values({ phoneE164: nextPhone(), preferredLanguage: "ta" })
    .returning();
  return c;
}

// Create one Issue with N linked tickets. The first ticket seeds the summary.
async function createIssueWithTickets(opts: {
  category: string;
  ward: string;
  status: Status;
  urgency: Urgency;
  count: number;
  ageDays: number;
  needsReviewEvery?: number; // mark every Kth ticket needs_review
}) {
  const texts = SAMPLE_TEXT[opts.category] ?? SAMPLE_TEXT.other;
  const summaryEn = pickSummary(opts.category);

  const [issue] = await db
    .insert(issues)
    .values({
      category: opts.category,
      ward: opts.ward,
      summary: summaryEn,
      reportCount: opts.count,
      urgency: opts.urgency,
      status: opts.status,
      createdAt: daysAgo(opts.ageDays),
      statusChangedAt: daysAgo(Math.max(0, opts.ageDays - 1)),
    })
    .returning();

  // Append-only status history: received, then current status if advanced.
  await db.insert(statusEvents).values({
    issueId: issue.id,
    fromStatus: null,
    toStatus: "received",
    changedBy: "system",
    createdAt: daysAgo(opts.ageDays),
  });
  if (opts.status !== "received") {
    await db.insert(statusEvents).values({
      issueId: issue.id,
      fromStatus: "received",
      toStatus: opts.status,
      changedBy: "staff",
      createdAt: daysAgo(Math.max(0, opts.ageDays - 1)),
    });
  }

  for (let i = 0; i < opts.count; i++) {
    const citizen = await createCitizen();
    const code = await nextReferenceCode();
    const needsReview = opts.needsReviewEvery
      ? i % opts.needsReviewEvery === 0
      : false;
    await db.insert(tickets).values({
      referenceCode: code,
      citizenId: citizen.id,
      issueId: issue.id,
      audioUrl: `seed://audio/${code}.ogg`,
      transcript: pick(texts, i),
      asrConfidence: needsReview ? 0.42 : 0.88,
      languageDetected: "ta",
      category: opts.category,
      categorySource: "auto",
      urgency: opts.urgency,
      status: opts.status,
      ward: opts.ward,
      needsReview,
      createdAt: daysAgo(Math.max(0, opts.ageDays - i * 0)),
    });
  }
  return issue;
}

async function main() {
  console.log("Seeding demo data...");

  // 1) The BIG water cluster — the star of the merge demo.
  await createIssueWithTickets({
    category: "water",
    ward: "ward_1",
    status: "in_progress",
    urgency: "urgent",
    count: 42,
    ageDays: 6,
    needsReviewEvery: 9,
  });

  // 2) Two medium clusters.
  await createIssueWithTickets({
    category: "roads",
    ward: "ward_2",
    status: "received",
    urgency: "normal",
    count: 5,
    ageDays: 3,
    needsReviewEvery: 4,
  });
  await createIssueWithTickets({
    category: "drainage",
    ward: "ward_3",
    status: "received",
    urgency: "urgent",
    count: 4,
    ageDays: 2,
  });

  // 3) Standalone Issues (one ticket each) spread across wards/categories.
  const singles: Array<{
    category: string;
    ward: string;
    status: Status;
    urgency: Urgency;
    ageDays: number;
  }> = [
    { category: "electricity", ward: "ward_1", status: "received", urgency: "normal", ageDays: 1 },
    { category: "electricity", ward: "ward_4", status: "resolved", urgency: "normal", ageDays: 12 },
    { category: "ration", ward: "ward_2", status: "in_progress", urgency: "normal", ageDays: 5 },
    { category: "ration", ward: "ward_3", status: "received", urgency: "normal", ageDays: 2 },
    { category: "pension", ward: "ward_4", status: "in_progress", urgency: "normal", ageDays: 8 },
    { category: "pension", ward: "ward_1", status: "resolved", urgency: "normal", ageDays: 20 },
    { category: "certificates", ward: "ward_2", status: "received", urgency: "normal", ageDays: 4 },
    { category: "certificates", ward: "ward_3", status: "closed_no_action", urgency: "normal", ageDays: 15 },
    { category: "roads", ward: "ward_4", status: "received", urgency: "urgent", ageDays: 1 },
    { category: "drainage", ward: "ward_1", status: "in_progress", urgency: "normal", ageDays: 7 },
    { category: "water", ward: "ward_2", status: "received", urgency: "normal", ageDays: 2 },
    { category: "other", ward: "ward_3", status: "received", urgency: "normal", ageDays: 3 },
    { category: "other", ward: "ward_4", status: "resolved", urgency: "normal", ageDays: 18 },
  ];

  for (const s of singles) {
    await createIssueWithTickets({ ...s, count: 1 });
  }

  // Report counts.
  const issueRows = await db.select().from(issues);
  const ticketRows = await db.select().from(tickets);
  console.log(
    `Seeded ${issueRows.length} issues and ${ticketRows.length} tickets.`,
  );
  console.log("Big water cluster: 42 tickets merged into one Issue in Gandhi Nagar.");

  await client.end();
}

main().catch(async (err) => {
  console.error("Seed failed:", err);
  await client.end();
  process.exit(1);
});
