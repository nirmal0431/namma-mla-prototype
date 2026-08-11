// Phase 4 duplicate detection.
//
// The rule (roadmap / PRD): compare a new ticket to OPEN issues in the SAME
// category and ward from the last 30 days; above the match, fold it into that
// parent Issue and bump the count — never create a second Issue for the same
// real-world problem. This is the *automatic* dedup, deliberately narrower than
// the staff manual merge (which is same-category, any ward — a human judgement).
//
// In this prototype the "similarity threshold" IS category + ward + recency +
// open-status: there is no embedding model, and the categoriser already maps a
// grievance to one of 8 buckets. The LLM classifier will sharpen the category
// signal behind the same seam; the fold logic here does not change.
//
// Merged citizens are NEVER told (CONTEXT.md). The folded ticket keeps its own
// TN-#### code and its own confirmation; only its Issue link changes. It adopts
// the parent's current status, exactly as a manual merge does.
//
// Mechanics mirror mergeIssues in actions.ts: every intake ticket is first born
// with its own singleton Issue (so the fast confirmation can go out before ASR
// finishes). dedupTicket then moves the ticket onto a matching parent and drops
// the empty singleton. Voice calls this AFTER transcription, once the category
// is actually known.

import { and, asc, desc, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { issues, tickets, statusEvents } from "@/db/schema";
import { DEDUP_WINDOW_MS } from "@/lib/config";

// Only OPEN issues absorb duplicates. A new report identical to a resolved or
// closed one is a fresh problem (or a Phase 5 "reopened" case), not a fold.
const OPEN_STATUSES = ["received", "in_progress"] as const;

export interface DedupResult {
  folded: boolean;
  issueId: string | null; // the ticket's final Issue after dedup
}

// Fold `ticketId` into a matching open parent Issue if one exists, deleting the
// ticket's own singleton Issue. No-op (folded:false) when nothing matches.
export async function dedupTicket(ticketId: string): Promise<DedupResult> {
  return db.transaction(async (tx) => {
    const [ticket] = await tx.select().from(tickets).where(eq(tickets.id, ticketId));
    if (!ticket) return { folded: false, issueId: null };

    const ownIssueId = ticket.issueId;
    const cutoff = new Date(Date.now() - DEDUP_WINDOW_MS);
    // NULL ward matches NULL ward (SQL `=` never matches NULL, so branch it).
    const wardMatch =
      ticket.ward == null ? isNull(issues.ward) : eq(issues.ward, ticket.ward);

    const [parent] = await tx
      .select()
      .from(issues)
      .where(
        and(
          eq(issues.category, ticket.category),
          wardMatch,
          inArray(issues.status, OPEN_STATUSES as unknown as string[]),
          gte(issues.createdAt, cutoff),
          ownIssueId ? ne(issues.id, ownIssueId) : undefined,
        ),
      )
      // Prefer the biggest, then oldest, cluster — the strongest fold and the
      // best demo (a new report drops straight into the 42-ticket water cluster).
      .orderBy(desc(issues.reportCount), asc(issues.createdAt))
      .limit(1);

    if (!parent) return { folded: false, issueId: ownIssueId };

    const now = new Date();
    // Move the ticket onto the parent and adopt the parent's status.
    await tx
      .update(tickets)
      .set({
        issueId: parent.id,
        status: parent.status,
        closeReason: parent.status === "closed_no_action" ? parent.closeReason : null,
        statusChangedAt: now,
      })
      .where(eq(tickets.id, ticketId));

    await recomputeIssue(tx, parent.id);

    // Drop the now-empty singleton the ticket left behind (history first, FK order).
    if (ownIssueId && ownIssueId !== parent.id) {
      await tx.delete(statusEvents).where(eq(statusEvents.issueId, ownIssueId));
      await tx.delete(issues).where(eq(issues.id, ownIssueId));
    }

    return { folded: true, issueId: parent.id };
  });
}

// Recompute an Issue's denormalised report_count and urgency from its tickets.
// Same pattern mergeIssues/splitTicket use; shared here for the fold path.
async function recomputeIssue(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  issueId: string,
): Promise<void> {
  const [{ count, anyUrgent }] = await tx
    .select({
      count: sql<number>`count(*)::int`,
      anyUrgent: sql<boolean>`bool_or(${tickets.urgency} = 'urgent')`,
    })
    .from(tickets)
    .where(eq(tickets.issueId, issueId));

  await tx
    .update(issues)
    .set({ reportCount: count, urgency: anyUrgent ? "urgent" : "normal" })
    .where(eq(issues.id, issueId));
}
