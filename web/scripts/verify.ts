import "./env";
import { db, client } from "@/db";
import { sql } from "drizzle-orm";
import { issues, tickets, citizens, statusEvents } from "@/db/schema";
import { count, eq, desc } from "drizzle-orm";

async function main() {
  const [c] = await db.select({ n: count() }).from(citizens);
  const [i] = await db.select({ n: count() }).from(issues);
  const [t] = await db.select({ n: count() }).from(tickets);
  const [s] = await db.select({ n: count() }).from(statusEvents);
  console.log(`citizens=${c.n}  issues=${i.n}  tickets=${t.n}  statusEvents=${s.n}`);

  // Biggest cluster
  const top = await db
    .select({
      summary: issues.summary,
      ward: issues.ward,
      category: issues.category,
      status: issues.status,
      urgency: issues.urgency,
      reportCount: issues.reportCount,
    })
    .from(issues)
    .orderBy(desc(issues.reportCount))
    .limit(3);
  console.log("Top issues by report count:");
  for (const r of top) {
    console.log(
      `  ${r.reportCount}x  ${r.category}/${r.ward}  [${r.urgency}/${r.status}]  ${r.summary}`,
    );
  }

  // Cross-check: tickets actually linked to the top water issue
  const [needsReview] = await db
    .select({ n: count() })
    .from(tickets)
    .where(eq(tickets.needsReview, true));
  console.log(`needs_review tickets: ${needsReview.n}`);

  // RLS sanity: confirm rowsecurity is on
  const rls = await db.execute(
    sql`select relname, relrowsecurity from pg_class where relname in ('citizens','issues','tickets','status_events','outbound_messages','counters') order by relname`,
  );
  console.log("RLS flags:", rls.map((r: Record<string, unknown>) => `${r.relname}=${r.relrowsecurity}`).join("  "));

  await client.end();
}

main().catch(async (e) => {
  console.error(e);
  await client.end();
  process.exit(1);
});
