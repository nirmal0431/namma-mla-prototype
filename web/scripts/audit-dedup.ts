// READ-ONLY dedup audit — validates the core assumption behind
// docs/ideas/semantic-sense-making.md: does the current exact-match dedup
// (category + ward + 30-day window) mis-cluster real grievances?
//
// It does NOT call any LLM and does NOT write anything. It groups OPEN issues
// the way the live dedup does and surfaces the four seams where exact-match can
// split what is really one problem, printing each issue's AI summary so a human
// can eyeball semantic duplicates:
//
//   1. NULL-WARD ORPHANS  — locality unknown, so dedup can only fold against
//      other null-ward issues; real duplicates in a known village stay split.
//   2. SAME KEY, SPLIT     — separate OPEN issues with the SAME category+ward
//      that never folded (created >30d apart, or born in the same minute race).
//   3. SAME WARD, X-CATEGORY — OPEN issues in one ward across different
//      categories: candidates a semantic pass might relate, exact-match cannot.
//   4. FULL LISTING        — every OPEN issue with a representative ai_summary
//      + facts, so genuine semantic dupes with different wording are visible.
//
// Run it yourself against prod (reads DATABASE_URL from web/.env.local):
//   npx tsx scripts/audit-dedup.ts

import "./env";
import { asc, eq, inArray } from "drizzle-orm";
import { db, client } from "@/db";
import { issues, tickets } from "@/db/schema";
import { categoryLabel, wardLabel, ageInDays } from "@/lib/reference";

const OPEN_STATUSES = ["received", "in_progress"] as const;

function summaryFor(
  rep: { aiSummary: string | null; rawText: string | null } | undefined,
): string {
  if (!rep) return "(no tickets)";
  if (rep.aiSummary) return rep.aiSummary.replace(/\s+/g, " ").trim();
  if (rep.rawText) return `[no AI] ${rep.rawText.replace(/\s+/g, " ").trim().slice(0, 120)}`;
  return "[no text / voice-only]";
}

async function main() {
  // Pull every OPEN issue and a representative ticket (oldest) for each.
  const openIssues = await db
    .select()
    .from(issues)
    .where(inArray(issues.status, OPEN_STATUSES as unknown as string[]))
    .orderBy(asc(issues.createdAt));

  if (openIssues.length === 0) {
    console.log("No open issues in the DB — nothing to audit.");
    await client.end();
    return;
  }

  // One representative ticket per issue (oldest first), for the summary text.
  const rep = new Map<string, { aiSummary: string | null; rawText: string | null }>();
  for (const iss of openIssues) {
    const [t] = await db
      .select({ aiSummary: tickets.aiSummary, rawText: tickets.rawText })
      .from(tickets)
      .where(eq(tickets.issueId, iss.id))
      .orderBy(asc(tickets.createdAt))
      .limit(1);
    if (t) rep.set(iss.id, t);
  }

  const line = (iss: (typeof openIssues)[number]) =>
    `  · [${iss.status}] ${categoryLabel(iss.category).en} / ${wardLabel(iss.ward).en} · ` +
    `${iss.reportCount} report(s) · ${ageInDays(iss.createdAt)}d old\n` +
    `      ↳ ${summaryFor(rep.get(iss.id))}`;

  console.log(`\n=== DEDUP AUDIT — ${openIssues.length} open issues ===\n`);

  // --- Seam 1: null-ward orphans ------------------------------------------
  const nullWard = openIssues.filter((i) => i.ward == null);
  console.log(`\n### 1. NULL-WARD ORPHANS (${nullWard.length}) — locality unknown, can only fold vs each other`);
  nullWard.forEach((i) => console.log(line(i)));

  // --- Seam 2: same category+ward, still split (should have folded) --------
  const byKey = new Map<string, typeof openIssues>();
  for (const i of openIssues) {
    const key = `${i.category}|${i.ward ?? "∅"}`;
    (byKey.get(key) ?? byKey.set(key, []).get(key)!).push(i);
  }
  const split = [...byKey.entries()].filter(([, arr]) => arr.length > 1);
  console.log(`\n### 2. SAME KEY, SPLIT (${split.length} keys) — identical category+ward that never merged`);
  for (const [key, arr] of split) {
    console.log(`  KEY ${key} — ${arr.length} separate issues:`);
    arr.forEach((i) => console.log(line(i)));
  }

  // --- Seam 3: same ward, cross-category ----------------------------------
  const byWard = new Map<string, typeof openIssues>();
  for (const i of openIssues) {
    if (i.ward == null) continue;
    (byWard.get(i.ward) ?? byWard.set(i.ward, []).get(i.ward)!).push(i);
  }
  const xcat = [...byWard.entries()].filter(
    ([, arr]) => new Set(arr.map((i) => i.category)).size > 1,
  );
  console.log(`\n### 3. SAME WARD, CROSS-CATEGORY (${xcat.length} wards) — semantic-merge candidates exact-match can't reach`);
  for (const [ward, arr] of xcat) {
    console.log(`  WARD ${wardLabel(ward).en} — ${arr.length} issues across ${new Set(arr.map((i) => i.category)).size} categories:`);
    arr.forEach((i) => console.log(line(i)));
  }

  // --- Seam 4: full listing for eyeballing semantic dupes -----------------
  console.log(`\n### 4. FULL OPEN-ISSUE LISTING (${openIssues.length}) — scan summaries for same-problem-different-words`);
  [...openIssues]
    .sort((a, b) => (a.ward ?? "").localeCompare(b.ward ?? "") || a.category.localeCompare(b.category))
    .forEach((i) => console.log(line(i)));

  // --- Verdict -------------------------------------------------------------
  console.log(`\n=== SIGNAL ===`);
  console.log(`  null-ward orphans:        ${nullWard.length}`);
  console.log(`  same-key split groups:    ${split.length}`);
  console.log(`  cross-category wards:     ${xcat.length}`);
  console.log(
    `\n  If seams 1–3 are ~0 and seam 4 shows no obvious same-problem/different-words\n` +
    `  pairs, exact-match is fine → ship priority-rank alone, defer semantic dedup.\n`,
  );

  await client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
