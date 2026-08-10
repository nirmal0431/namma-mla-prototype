// Read-side data access for the staff dashboard. Server-only.
//
// The list is the whole product surface for staff, so it ships denormalised and
// pre-sorted: urgent first, then oldest first (the age of the oldest open issue
// is the thing a staffer is judged on). Tickets are grouped under their issue.

import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { issues, tickets, citizens } from "@/db/schema";

export type TicketRow = typeof tickets.$inferSelect & {
  phoneE164: string | null;
};

export type IssueWithTickets = typeof issues.$inferSelect & {
  tickets: TicketRow[];
};

// All issues with their linked tickets, sorted urgent-first then oldest-first.
export async function listIssues(): Promise<IssueWithTickets[]> {
  const issueRows = await db.select().from(issues);
  if (issueRows.length === 0) return [];

  const issueIds = issueRows.map((i) => i.id);
  const ticketRows = await db
    .select({
      ticket: tickets,
      phoneE164: citizens.phoneE164,
    })
    .from(tickets)
    .leftJoin(citizens, eq(tickets.citizenId, citizens.id))
    .where(inArray(tickets.issueId, issueIds))
    .orderBy(asc(tickets.createdAt));

  const byIssue = new Map<string, TicketRow[]>();
  for (const row of ticketRows) {
    if (!row.ticket.issueId) continue;
    const list = byIssue.get(row.ticket.issueId) ?? [];
    list.push({ ...row.ticket, phoneE164: row.phoneE164 });
    byIssue.set(row.ticket.issueId, list);
  }

  const withTickets: IssueWithTickets[] = issueRows.map((i) => ({
    ...i,
    tickets: byIssue.get(i.id) ?? [],
  }));

  const urgentFirstOldestFirst = (a: IssueWithTickets, b: IssueWithTickets) => {
    const au = a.urgency === "urgent" ? 0 : 1;
    const bu = b.urgency === "urgent" ? 0 : 1;
    if (au !== bu) return au - bu;
    return a.createdAt.getTime() - b.createdAt.getTime();
  };
  withTickets.sort(urgentFirstOldestFirst);
  return withTickets;
}
