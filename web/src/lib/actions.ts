"use server";

// Staff mutations. Every one runs in a transaction, re-checks auth, and
// revalidates the dashboard. Core rule from CONTEXT.md holds throughout:
// Ticket and Issue stay SEPARATE. Status is authoritative on the Issue and
// propagates down to its Tickets; merge/split move the ticket->issue link and
// never collapse the two entities.

import { revalidatePath } from "next/cache";
import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { issues, tickets, statusEvents, citizens } from "@/db/schema";
import { isAuthed, signOut } from "@/lib/auth";
import { applyIssueStatus } from "@/lib/status";
import { sendText } from "@/lib/whatsapp/client";
import { cannedReply, isCannedReplyKey } from "@/lib/templates";
import { localityById } from "@/lib/locality";
import { convertPendingIntake } from "@/lib/intake";
import { summariseCluster } from "@/lib/copilot";

async function requireAuth() {
  if (!(await isAuthed())) throw new Error("Not authorised");
}

// --- Status change -------------------------------------------------------
// One tap. Delegates to the status core (applyIssueStatus): updates the Issue,
// appends an append-only StatusEvent, propagates to every linked Ticket, and —
// new in Phase 4 — auto-sends each linked citizen a fixed Tamil update. Staff
// write nothing. closed_no_action requires a reason from the fixed list.
export async function setIssueStatus(
  issueId: string,
  status: string,
  closeReason?: string | null,
): Promise<{ ok: boolean; error?: string }> {
  await requireAuth();
  const res = await applyIssueStatus(issueId, status, closeReason ?? null, "staff");
  if (res.ok) revalidatePath("/");
  return { ok: res.ok, error: res.error };
}

// --- Locality assignment -------------------------------------------------
// Staff set (or correct) the locality for an Issue and all its tickets. The
// value is a gazetteer id (validated against the constituency locality list);
// wardLabel renders it bilingually. Applied to the whole cluster so the Issue
// and every constituent ticket agree on one locality.
export async function setIssueLocality(
  issueId: string,
  localityId: string,
): Promise<{ ok: boolean; error?: string }> {
  await requireAuth();
  if (!localityById(localityId)) return { ok: false, error: "Unknown locality." };
  await db.transaction(async (tx) => {
    const [issue] = await tx.select().from(issues).where(eq(issues.id, issueId));
    if (!issue) throw new Error("Issue not found");
    await tx.update(issues).set({ ward: localityId }).where(eq(issues.id, issueId));
    await tx.update(tickets).set({ ward: localityId }).where(eq(tickets.issueId, issueId));
  });
  revalidatePath("/");
  return { ok: true };
}

// --- Locate a pending intake ---------------------------------------------
// Locality-first ticketing: staff assign a locality to a grievance held pending
// (a brand-new citizen who never told us their area), which MINTS the located
// ticket and finally sends the citizen their TN. Validated + auth-guarded like
// every mutation; the minting itself lives in intake.ts (one code path).
export async function locatePendingIntake(
  pendingId: string,
  localityId: string,
): Promise<{ ok: boolean; referenceCode?: string; error?: string }> {
  await requireAuth();
  const res = await convertPendingIntake(pendingId, localityId);
  if (res.ok) revalidatePath("/");
  return res;
}

// --- Merge ---------------------------------------------------------------
// Fold the secondary Issue's tickets into the primary Issue. The primary keeps
// its status; every moved ticket adopts it. Never told to the citizen — from
// their side nothing changes (CONTEXT.md). Reversible via split.
export async function mergeIssues(
  primaryId: string,
  secondaryId: string,
): Promise<{ ok: boolean; error?: string }> {
  await requireAuth();
  if (primaryId === secondaryId) return { ok: false, error: "Pick two different issues." };

  await db.transaction(async (tx) => {
    const [primary] = await tx.select().from(issues).where(eq(issues.id, primaryId));
    const [secondary] = await tx.select().from(issues).where(eq(issues.id, secondaryId));
    if (!primary || !secondary) throw new Error("Issue not found");

    const now = new Date();
    // Move every secondary ticket onto the primary issue and adopt its status.
    await tx
      .update(tickets)
      .set({ issueId: primaryId, status: primary.status, statusChangedAt: now })
      .where(eq(tickets.issueId, secondaryId));

    const [{ count }] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(tickets)
      .where(eq(tickets.issueId, primaryId));

    await tx
      .update(issues)
      .set({
        reportCount: count,
        urgency:
          primary.urgency === "urgent" || secondary.urgency === "urgent"
            ? "urgent"
            : "normal",
      })
      .where(eq(issues.id, primaryId));

    // Secondary issue is now empty. Drop its history then itself (FK order).
    await tx.delete(statusEvents).where(eq(statusEvents.issueId, secondaryId));
    await tx.delete(issues).where(eq(issues.id, secondaryId));
  });

  revalidatePath("/");
  return { ok: true };
}

// --- Split ---------------------------------------------------------------
// Pull one wrongly-merged ticket back out into its own Issue. The riskiest
// feature's safety net — a bad merge would otherwise send someone else's
// updates to this citizen. Ships day one (CONTEXT.md).
export async function splitTicket(
  ticketId: string,
): Promise<{ ok: boolean; error?: string }> {
  await requireAuth();

  await db.transaction(async (tx) => {
    const [ticket] = await tx.select().from(tickets).where(eq(tickets.id, ticketId));
    if (!ticket) throw new Error("Ticket not found");
    const parentId = ticket.issueId;

    const summary = (ticket.transcript ?? ticket.rawText ?? "").slice(0, 120) ||
      `${ticket.category} report`;

    const [newIssue] = await tx
      .insert(issues)
      .values({
        category: ticket.category,
        ward: ticket.ward,
        summary,
        reportCount: 1,
        urgency: ticket.urgency,
        status: ticket.status,
      })
      .returning();

    await tx.insert(statusEvents).values({
      issueId: newIssue.id,
      fromStatus: null,
      toStatus: ticket.status,
      changedBy: "staff",
    });

    await tx
      .update(tickets)
      .set({ issueId: newIssue.id })
      .where(eq(tickets.id, ticketId));

    // Recompute the parent it left behind.
    if (parentId) {
      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(tickets)
        .where(eq(tickets.issueId, parentId));

      if (count === 0) {
        await tx.delete(statusEvents).where(eq(statusEvents.issueId, parentId));
        await tx.delete(issues).where(eq(issues.id, parentId));
      } else {
        const [{ anyUrgent }] = await tx
          .select({
            anyUrgent: sql<boolean>`bool_or(${tickets.urgency} = 'urgent')`,
          })
          .from(tickets)
          .where(eq(tickets.issueId, parentId));
        await tx
          .update(issues)
          .set({ reportCount: count, urgency: anyUrgent ? "urgent" : "normal" })
          .where(eq(issues.id, parentId));
      }
    }
  });

  revalidatePath("/");
  return { ok: true };
}

// --- Transcript correction ----------------------------------------------
// Inline fix for needs_review tickets. Editing the transcript marks it edited
// and clears the review flag — but NEVER touches audio_url. The recording is
// the record; the transcript is derived data (CONTEXT.md).
export async function correctTranscript(
  ticketId: string,
  transcript: string,
): Promise<{ ok: boolean; error?: string }> {
  await requireAuth();
  const clean = transcript.trim();
  if (!clean) return { ok: false, error: "Transcript cannot be empty." };

  await db
    .update(tickets)
    .set({ transcript: clean, transcriptEdited: true, needsReview: false })
    .where(eq(tickets.id, ticketId));

  revalidatePath("/");
  return { ok: true };
}

// --- Canned reply --------------------------------------------------------
// Send a citizen one of the fixed canned replies with a single tap. Targets a
// specific TICKET (a specific citizen), not the Issue — an Issue can bundle many
// citizens, and a reply is a one-to-one nudge. Renders the fixed Tamil body,
// sends via the same client as every other message (so it's logged to
// OutboundMessage with its template key = full record of what was said). No free
// text ever reaches a citizen here. `deliveryStatus` surfaces a failure (e.g.
// outside Meta's 24-hour window) in the dashboard like any other send.
export async function sendCannedReply(
  ticketId: string,
  replyKey: string,
): Promise<{ ok: boolean; error?: string }> {
  await requireAuth();
  if (!isCannedReplyKey(replyKey)) return { ok: false, error: "Unknown reply." };

  const [row] = await db
    .select({ referenceCode: tickets.referenceCode, phone: citizens.phoneE164 })
    .from(tickets)
    .innerJoin(citizens, eq(tickets.citizenId, citizens.id))
    .where(eq(tickets.id, ticketId));
  if (!row) return { ok: false, error: "Ticket not found." };

  const res = await sendText(row.phone, cannedReply(replyKey, row.referenceCode), {
    templateKey: replyKey,
    ticketId,
  });

  revalidatePath("/");
  if (!res.delivered) {
    return { ok: false, error: "Message could not be sent (reply window may have closed)." };
  }
  return { ok: true };
}

// --- Staffer copilot: cluster brief --------------------------------------
// Generate (and cache) the AI cluster brief for one multi-ticket issue. Read-
// only over grievance data — writes ONLY the cached brief back onto the issue,
// never touches a citizen. Triggered by the staffer expanding/refreshing a
// cluster (not on every render), so cost is tied to explicit demand. Returns the
// brief text; on a gate-off / model failure returns ok:false and the UI keeps
// showing the per-ticket AI reads. See docs/ideas/staffer-copilot.md.
export async function generateClusterBrief(
  issueId: string,
): Promise<{ ok: boolean; brief?: string; error?: string }> {
  await requireAuth();

  const [issue] = await db.select().from(issues).where(eq(issues.id, issueId));
  if (!issue) return { ok: false, error: "Issue not found." };

  const ticketRows = await db
    .select()
    .from(tickets)
    .where(eq(tickets.issueId, issueId));
  if (ticketRows.length < 2) {
    // A single-ticket issue has nothing to synthesise — the ticket's own AiRead
    // already says everything. Guard here too so a stale client can't force it.
    return { ok: false, error: "Nothing to summarise for a single report." };
  }

  const result = await summariseCluster({
    category: issue.category,
    ward: issue.ward,
    tickets: ticketRows.map((t) => ({
      aiSummary: t.aiSummary,
      aiFacts: t.aiFacts,
      rawText: t.rawText,
      transcript: t.transcript,
      urgency: t.urgency,
      ward: t.ward,
      createdAt: t.createdAt,
    })),
  });

  if (!result) {
    return { ok: false, error: "Copilot is unavailable right now." };
  }

  await db
    .update(issues)
    .set({
      clusterBrief: result.brief,
      clusterBriefAt: new Date(),
      clusterBriefCount: result.stats.reportCount,
    })
    .where(eq(issues.id, issueId));

  revalidatePath("/");
  return { ok: true, brief: result.brief };
}

export async function logout(): Promise<void> {
  await signOut();
  revalidatePath("/");
}

// Candidate issues to merge INTO: same category, excluding the source. Manual
// staff merge is a human judgement, so it is NOT constrained to the same ward
// the way Phase 4's automatic dedup will be — a staffer may decide two issues
// in different wards are the same real-world problem. Kept server-side so the
// client only ever sends ids.
export async function mergeCandidates(issueId: string) {
  await requireAuth();
  const [source] = await db.select().from(issues).where(eq(issues.id, issueId));
  if (!source) return [];
  return db
    .select()
    .from(issues)
    .where(and(ne(issues.id, issueId), eq(issues.category, source.category)));
}
