// Read-side data access for the staff dashboard. Server-only.
//
// The list is the whole product surface for staff, so it ships denormalised and
// pre-sorted: urgent first, then oldest first (the age of the oldest open issue
// is the thing a staffer is judged on). Tickets are grouped under their issue.

import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  issues,
  tickets,
  citizens,
  ticketAttachments,
  statusEvents,
  pendingIntakes,
} from "@/db/schema";

export type AttachmentRow = typeof ticketAttachments.$inferSelect;

export type TicketRow = typeof tickets.$inferSelect & {
  phoneE164: string | null;
  attachments: AttachmentRow[];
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

  // Photos, grouped by ticket. Oldest-first so the original photo leads.
  const ticketIds = ticketRows.map((r) => r.ticket.id);
  const attachmentsByTicket = new Map<string, AttachmentRow[]>();
  if (ticketIds.length > 0) {
    const attachmentRows = await db
      .select()
      .from(ticketAttachments)
      .where(inArray(ticketAttachments.ticketId, ticketIds))
      .orderBy(asc(ticketAttachments.createdAt));
    for (const a of attachmentRows) {
      const list = attachmentsByTicket.get(a.ticketId) ?? [];
      list.push(a);
      attachmentsByTicket.set(a.ticketId, list);
    }
  }

  const byIssue = new Map<string, TicketRow[]>();
  for (const row of ticketRows) {
    if (!row.ticket.issueId) continue;
    const list = byIssue.get(row.ticket.issueId) ?? [];
    list.push({
      ...row.ticket,
      phoneE164: row.phoneE164,
      attachments: attachmentsByTicket.get(row.ticket.id) ?? [],
    });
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

// --- Pending-location queue ----------------------------------------------
// Locality-first ticketing: grievances held pending a location (no ticket, no TN
// yet) because a brand-new citizen never told us their area. Staff locate these
// from the dashboard, which mints the ticket. Oldest-first — the longest-waiting
// citizen is served first. Almost always empty (most citizens answer, or reuse
// covers them), so the surface stays invisible until it's needed.
export type PendingIntakeRow = {
  id: string;
  kind: string;
  text: string; // typed body / transcript / a photo-only marker
  category: string;
  // Semantic intake (A1): the classifier's one-line summary, null on the keyword
  // fallback. Helps staff understand the grievance before they pick a locality.
  aiSummary: string | null;
  phoneE164: string | null;
  createdAt: Date;
};

export async function listPendingIntakes(): Promise<PendingIntakeRow[]> {
  const rows = await db
    .select({
      id: pendingIntakes.id,
      kind: pendingIntakes.kind,
      rawText: pendingIntakes.rawText,
      transcript: pendingIntakes.transcript,
      category: pendingIntakes.category,
      aiSummary: pendingIntakes.aiSummary,
      createdAt: pendingIntakes.createdAt,
      phoneE164: citizens.phoneE164,
    })
    .from(pendingIntakes)
    .leftJoin(citizens, eq(pendingIntakes.citizenId, citizens.id))
    .orderBy(asc(pendingIntakes.createdAt));

  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    text: r.transcript || r.rawText || (r.kind === "image" ? "Photo (no caption)" : "Voice note"),
    category: r.category,
    aiSummary: r.aiSummary,
    phoneE164: r.phoneE164,
    createdAt: r.createdAt,
  }));
}

// --- Office intelligence (private, office-only) --------------------------
//
// The credit ledger + ward breakdown that power the /insights screen. Read-only
// aggregates over data that already exists — no new capture path. Everything is
// framed as work DONE (received, consolidated, acted on, resolved): there is
// deliberately NO "open backlog" number here, because the point of this screen
// is to hand the office credit for work it already did, never to expose a
// tally of what's unresolved (see CONTEXT.md — private-by-default is a product
// requirement, not a setting).

export type WardStat = {
  key: string; // WardKey
  totalReports: number; // sum of report_count across the ward's issues
  openIssues: number;
  loudest: { category: string; summary: string; reportCount: number } | null;
};

export type OfficeIntelligence = {
  reportsReceived: number; // every citizen report (sum of report_count)
  issuesCount: number; // distinct real-world problems after dedup
  duplicatesFolded: number; // reportsReceived - issuesCount
  actedOn: number; // issues past "received"
  resolved: number; // issues marked resolved
  medianFirstResponseDays: number | null; // null when nothing has advanced yet
  wards: WardStat[]; // ranked by total reports, loudest first
  unassignedIssues: number; // issues with no ward yet (honest: ward-tagging gap)
};

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export async function getOfficeIntelligence(): Promise<OfficeIntelligence> {
  const issueRows = await db.select().from(issues);
  const eventRows = await db.select().from(statusEvents);

  const isOpen = (s: string) => s !== "resolved" && s !== "closed_no_action";

  const reportsReceived = issueRows.reduce((n, i) => n + i.reportCount, 0);
  const issuesCount = issueRows.length;
  const duplicatesFolded = Math.max(0, reportsReceived - issuesCount);
  const actedOn = issueRows.filter((i) => i.status !== "received").length;
  const resolved = issueRows.filter((i) => i.status === "resolved").length;

  // Median time-to-first-response: for each issue, the earliest event that moved
  // it OFF "received" (the first real staff action), measured from issue
  // creation. Reconstructed from the append-only status_events log — the
  // accurate source. When the log has no advance event for an acted-on issue
  // (e.g. current prod data predates event logging), fall back to the issue's
  // statusChangedAt so the metric still reflects reality instead of going blank.
  // Issues never advanced past "received" don't count either way.
  const firstMoveByIssue = new Map<string, Date>();
  for (const e of eventRows) {
    if (e.toStatus === "received") continue;
    const prev = firstMoveByIssue.get(e.issueId);
    if (!prev || e.createdAt < prev) firstMoveByIssue.set(e.issueId, e.createdAt);
  }
  const responseDays: number[] = [];
  for (const i of issueRows) {
    if (i.status === "received") continue; // never actioned
    const movedAt = firstMoveByIssue.get(i.id) ?? i.statusChangedAt;
    const days = (movedAt.getTime() - i.createdAt.getTime()) / 86_400_000;
    if (days >= 0) responseDays.push(days);
  }
  const medianFirstResponseDays = median(responseDays);

  // Ward breakdown. Null-ward issues (live intake arrives ward-less) are counted
  // honestly in their own bucket rather than hidden.
  const byWard = new Map<string, typeof issueRows>();
  let unassignedIssues = 0;
  for (const i of issueRows) {
    if (i.ward === null) {
      unassignedIssues += 1;
      continue;
    }
    const list = byWard.get(i.ward) ?? [];
    list.push(i);
    byWard.set(i.ward, list);
  }
  const wards: WardStat[] = [];
  for (const [key, list] of byWard) {
    const totalReports = list.reduce((n, i) => n + i.reportCount, 0);
    const openIssues = list.filter((i) => isOpen(i.status)).length;
    const loudestIssue = list.reduce((a, b) =>
      b.reportCount > a.reportCount ? b : a,
    );
    wards.push({
      key,
      totalReports,
      openIssues,
      loudest: {
        category: loudestIssue.category,
        summary: loudestIssue.summary,
        reportCount: loudestIssue.reportCount,
      },
    });
  }
  wards.sort((a, b) => b.totalReports - a.totalReports);

  return {
    reportsReceived,
    issuesCount,
    duplicatesFolded,
    actedOn,
    resolved,
    medianFirstResponseDays,
    wards,
    unassignedIssues,
  };
}
