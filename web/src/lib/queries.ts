// Read-side data access for the staff dashboard. Server-only.
//
// The list is the whole product surface for staff, so it ships denormalised and
// pre-sorted: urgent first, then oldest first (the age of the oldest open issue
// is the thing a staffer is judged on). Tickets are grouped under their issue.

import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { priorityRankEnabled } from "@/lib/config";
import { computePriority, byPriority, type Priority } from "@/lib/priority";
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
  // Present only when COPILOT_PRIORITY=1 (priorityRankEnabled). Drives both the
  // board sort and the priority badge. Undefined = the classic urgent→oldest sort.
  priority?: Priority;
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

  const rankOn = priorityRankEnabled();
  const withTickets: IssueWithTickets[] = issueRows.map((i) => {
    const tks = byIssue.get(i.id) ?? [];
    return {
      ...i,
      tickets: tks,
      // Deterministic, no network — compute only when the gate is on so the
      // classic sort (and undefined badge) is byte-for-byte unchanged when off.
      priority: rankOn
        ? computePriority({ category: i.category, ward: i.ward, urgency: i.urgency, tickets: tks })
        : undefined,
    };
  });

  if (rankOn) {
    withTickets.sort(byPriority);
  } else {
    // Classic sort: urgent first, then oldest first.
    withTickets.sort((a, b) => {
      const au = a.urgency === "urgent" ? 0 : 1;
      const bu = b.urgency === "urgent" ? 0 : 1;
      if (au !== bu) return au - bu;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });
  }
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

// ---------------------------------------------------------------------------
// Reports — the dated MLA credit brief (see docs/ideas/reports-mla-brief.md).
//
// Where getOfficeIntelligence() answers "all-time, right now", this answers
// "what did the office DO in THIS window". Additive credit framing only — every
// number is work done in the period; deliberately NO week-vs-week deltas (a
// comparison that can go negative would betray the credit-only, never-red ethos).
// Read-only over existing tables — no migration. Windows are Mon–Sun / calendar
// months in IST (the office's wall clock), computed from UTC timestamps.
// ---------------------------------------------------------------------------

export const PERIOD_PRESETS = [
  "this_week",
  "last_week",
  "this_month",
  "last_month",
] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export type PeriodReport = {
  preset: PeriodPreset;
  label: string; // "This week"
  start: Date; // inclusive
  end: Date; // exclusive
  received: number; // tickets (reports) created in the window
  newIssues: number; // distinct issues first opened in the window
  duplicatesFolded: number; // repeat reports folded = received − newIssues
  actedOn: number; // distinct issues moved off "received" in the window
  resolved: number; // distinct issues resolved in the window
  localityCount: number; // distinct localities that reported in the window
  topLocalities: { key: string; reports: number }[]; // top 3 by window reports
  loudestCluster: { category: string; summary: string; reports: number } | null;
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// The window bounds for a preset, in IST wall-clock, returned as UTC instants.
// Date.UTC handles month/day under- and overflow (e.g. day 1 of "next month",
// or a negative day rolling into the previous month), so the arithmetic stays
// simple and correct across boundaries. Exported for unit testing the date math.
export function periodRange(preset: PeriodPreset): { start: Date; end: Date; label: string } {
  const ist = new Date(Date.now() + IST_OFFSET_MS); // IST wall-clock in UTC fields
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  const d = ist.getUTCDate();
  const daysSinceMon = (ist.getUTCDay() + 6) % 7; // Mon = 0 … Sun = 6
  const istMidnightUtc = (yy: number, mm: number, dd: number) =>
    new Date(Date.UTC(yy, mm, dd) - IST_OFFSET_MS);

  switch (preset) {
    case "this_week": {
      const start = istMidnightUtc(y, m, d - daysSinceMon);
      return { start, end: new Date(start.getTime() + 7 * DAY_MS), label: "This week" };
    }
    case "last_week": {
      const thisStart = istMidnightUtc(y, m, d - daysSinceMon);
      return {
        start: new Date(thisStart.getTime() - 7 * DAY_MS),
        end: thisStart,
        label: "Last week",
      };
    }
    case "this_month": {
      return {
        start: istMidnightUtc(y, m, 1),
        end: istMidnightUtc(y, m + 1, 1),
        label: "This month",
      };
    }
    case "last_month": {
      return {
        start: istMidnightUtc(y, m - 1, 1),
        end: istMidnightUtc(y, m, 1),
        label: "Last month",
      };
    }
  }
}

export function isPeriodPreset(v: string | null | undefined): v is PeriodPreset {
  return !!v && (PERIOD_PRESETS as readonly string[]).includes(v);
}

export async function getPeriodReport(
  preset: PeriodPreset = "this_week",
): Promise<PeriodReport> {
  const { start, end, label } = periodRange(preset);

  const [windowTickets, windowEvents, allIssues] = await Promise.all([
    db
      .select()
      .from(tickets)
      .where(and(gte(tickets.createdAt, start), lt(tickets.createdAt, end))),
    db
      .select()
      .from(statusEvents)
      .where(
        and(gte(statusEvents.createdAt, start), lt(statusEvents.createdAt, end)),
      ),
    db.select().from(issues),
  ]);

  const received = windowTickets.length;
  const newIssues = allIssues.filter(
    (i) => i.createdAt >= start && i.createdAt < end,
  ).length;
  const duplicatesFolded = Math.max(0, received - newIssues);

  // Resolutions / first actions are reconstructed from the append-only event
  // log, keyed by the event's own timestamp so they land in the right window.
  const resolved = new Set(
    windowEvents.filter((e) => e.toStatus === "resolved").map((e) => e.issueId),
  ).size;
  const actedOn = new Set(
    windowEvents.filter((e) => e.toStatus !== "received").map((e) => e.issueId),
  ).size;

  // Locality + loudest-cluster tallies over the window's reports only.
  const byWard = new Map<string, number>();
  const byIssue = new Map<string, number>();
  for (const t of windowTickets) {
    if (t.ward) byWard.set(t.ward, (byWard.get(t.ward) ?? 0) + 1);
    if (t.issueId) byIssue.set(t.issueId, (byIssue.get(t.issueId) ?? 0) + 1);
  }

  const topLocalities = [...byWard.entries()]
    .map(([key, reports]) => ({ key, reports }))
    .sort((a, b) => b.reports - a.reports)
    .slice(0, 3);

  let loudestCluster: PeriodReport["loudestCluster"] = null;
  if (byIssue.size > 0) {
    const [loudId, reports] = [...byIssue.entries()].reduce((a, b) =>
      b[1] > a[1] ? b : a,
    );
    const issue = allIssues.find((i) => i.id === loudId);
    if (issue) {
      loudestCluster = {
        category: issue.category,
        summary: issue.summary,
        reports,
      };
    }
  }

  return {
    preset,
    label,
    start,
    end,
    received,
    newIssues,
    duplicatesFolded,
    actedOn,
    resolved,
    localityCount: byWard.size,
    topLocalities,
    loudestCluster,
  };
}
