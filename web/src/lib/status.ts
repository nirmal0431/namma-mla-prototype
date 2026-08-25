// Phase 4 status-change core + auto status-updates.
//
// This is the plain (non-"use server") core that the staff server action wraps.
// Keeping it out of actions.ts lets the offline simulator drive a status change
// end-to-end (it can't hold the staff auth cookie) and proves the citizen gets
// a Tamil update, which is the Phase 4 exit gate.
//
// Rules held here:
//  - Status is authoritative on the Issue and propagates to every linked Ticket
//    (unchanged from Phase 2). Append-only StatusEvent per change.
//  - On every real change, every linked citizen gets a fixed Tamil message with
//    their own ID and the new status. Staff write nothing. No LLM text.
//  - closed_no_action requires a reason from the fixed list; it is included in
//    the message.
//  - Rate limit: at most one auto-message per ticket per hour.
//  - Merge/split do NOT call this — from a citizen's side a merge changes
//    nothing and they are never told (CONTEXT.md), so those stay silent.

import { and, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { citizens, issues, outboundMessages, statusEvents, tickets } from "@/db/schema";
import { CLOSE_REASONS, STATUSES, type Status } from "@/lib/reference";
import { STATUS_UPDATE_RATE_LIMIT_MS } from "@/lib/config";
import { sendText } from "@/lib/whatsapp/client";
import * as t from "@/lib/templates";

function isStatus(v: string): v is Status {
  return (STATUSES as readonly string[]).includes(v);
}

export interface ApplyStatusResult {
  ok: boolean;
  error?: string;
  changed: boolean; // true only when the status/reason actually moved
}

// Apply a status change to an Issue and notify its citizens. `changedBy` is
// "staff" from the dashboard action or "system" from the simulator/automation.
export async function applyIssueStatus(
  issueId: string,
  status: string,
  closeReason: string | null,
  changedBy: string,
): Promise<ApplyStatusResult> {
  if (!isStatus(status)) return { ok: false, error: "Unknown status", changed: false };

  if (status === "closed_no_action") {
    const valid = (CLOSE_REASONS as readonly { key: string }[]).some(
      (r) => r.key === closeReason,
    );
    if (!valid) return { ok: false, error: "A close reason is required.", changed: false };
  }

  const changed = await db.transaction(async (tx) => {
    const [issue] = await tx.select().from(issues).where(eq(issues.id, issueId));
    if (!issue) throw new Error("Issue not found");
    // Re-tapping the same non-closed status is a no-op (no event, no message).
    if (issue.status === status && status !== "closed_no_action") return false;

    const now = new Date();
    await tx
      .update(issues)
      .set({
        status,
        closeReason: status === "closed_no_action" ? closeReason ?? null : null,
        statusChangedAt: now,
      })
      .where(eq(issues.id, issueId));

    await tx.insert(statusEvents).values({
      issueId,
      fromStatus: issue.status,
      toStatus: status,
      changedBy,
    });

    await tx
      .update(tickets)
      .set({
        status,
        closeReason: status === "closed_no_action" ? closeReason ?? null : null,
        statusChangedAt: now,
      })
      .where(eq(tickets.issueId, issueId));

    return true;
  });

  // Notify AFTER the transaction commits — sending is an external side effect.
  if (changed) {
    await notifyStatusUpdate(issueId, status, status === "closed_no_action" ? closeReason : null);
  }

  return { ok: true, changed };
}

// Fire the fixed Tamil status message to every citizen linked to the Issue,
// respecting the one-per-ticket-per-hour rate limit. Each send is logged to
// OutboundMessage (via sendText) so we can prove what was sent.
async function notifyStatusUpdate(
  issueId: string,
  status: Status,
  closeReason: string | null,
): Promise<void> {
  const recipients = await db
    .select({
      ticketId: tickets.id,
      referenceCode: tickets.referenceCode,
      phone: citizens.phoneE164,
    })
    .from(tickets)
    .innerJoin(citizens, eq(tickets.citizenId, citizens.id))
    .where(eq(tickets.issueId, issueId));

  const since = new Date(Date.now() - STATUS_UPDATE_RATE_LIMIT_MS);

  // F6: one status update per distinct CITIZEN per change. A citizen who filed
  // several reports that landed in the same cluster should not receive several
  // identical "in progress" messages for one staff action. Group by phone, and
  // rate-limit on the citizen: skip them if ANY of their tickets in this issue was
  // already messaged within the window.
  const byPhone = new Map<string, { ticketId: string; referenceCode: string }[]>();
  for (const r of recipients) {
    const arr = byPhone.get(r.phone) ?? [];
    arr.push({ ticketId: r.ticketId, referenceCode: r.referenceCode });
    byPhone.set(r.phone, arr);
  }

  for (const [phone, ticketsForPhone] of byPhone) {
    const [recent] = await db
      .select({ id: outboundMessages.id })
      .from(outboundMessages)
      .where(
        and(
          inArray(
            outboundMessages.ticketId,
            ticketsForPhone.map((tk) => tk.ticketId),
          ),
          eq(outboundMessages.templateKey, "status_update"),
          gte(outboundMessages.createdAt, since),
        ),
      )
      .limit(1);
    if (recent) continue; // this citizen already got an update within the hour

    // Reference one of their tickets (the first) — the update speaks to the
    // shared problem, not a specific report, so one code is representative.
    const chosen = ticketsForPhone[0];
    await sendText(phone, t.statusUpdate(chosen.referenceCode, status, closeReason), {
      templateKey: "status_update",
      ticketId: chosen.ticketId,
    });
  }
}
