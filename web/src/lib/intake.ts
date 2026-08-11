// The citizen intake pipeline. One normalized inbound message in, one of a few
// outcomes out. This is the trusted core the webhook route and the offline
// simulator both call.
//
// Rules enforced here (CONTEXT.md / PRD 6):
//  - One inbound message creates exactly one ticket; a follow-up from the same
//    number within FOLLOW_UP_WINDOW_MS attaches as a note instead.
//  - A new ticket also gets its own Issue (one ticket = one Issue). Phase 4
//    dedup merges Issues later; until then every ticket is visible in the
//    dashboard, which lists Issues.
//  - Confirmation with the ticket ID goes out BEFORE transcription (<=10s),
//    and it NEVER contains the transcript — receipt, not comprehension.
//  - Audio is retained; the transcript is derived. needs_review is set by low
//    ASR confidence or truncation.
//  - Non-text/voice media is refused with one Tamil reply and no ticket.

import { and, desc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { citizens, issues, tickets, statusEvents } from "@/db/schema";
import { nextReferenceCode } from "@/lib/reference-code";
import { categorize } from "@/lib/categorize";
import { transcribe } from "@/lib/asr/sarvam";
import { fetchAndStoreAudio } from "@/lib/whatsapp/media";
import { sendText } from "@/lib/whatsapp/client";
import * as t from "@/lib/templates";
import {
  FOLLOW_UP_WINDOW_MS,
  MAX_VOICE_SECONDS,
  NEEDS_REVIEW_THRESHOLD,
} from "@/lib/config";
import type { NormalizedInbound } from "@/lib/whatsapp/types";

export type IntakeOutcome =
  | { action: "created"; referenceCode: string; category: string; urgency: string; needsReview: boolean; truncated: boolean }
  | { action: "attached"; referenceCode: string }
  | { action: "rejected"; unsupportedType: string }
  | { action: "greeted" }; // greeting only (no grievance content)

export async function handleInbound(msg: NormalizedInbound): Promise<IntakeOutcome> {
  const { citizenId, firstContact } = await upsertCitizen(msg.from);

  // Unsupported media: one Tamil refusal, no ticket.
  if (msg.kind === "unsupported") {
    await sendText(msg.from, t.unsupportedMedia(), { templateKey: "unsupported_media" });
    return { action: "rejected", unsupportedType: msg.unsupportedType ?? "unknown" };
  }

  // First contact gets the greeting explaining what the number does. We still
  // process the grievance they sent in the same message.
  if (firstContact) {
    await sendText(msg.from, t.greeting(), { templateKey: "greeting" });
  }

  // Follow-up within the window attaches to the open ticket as a note.
  const recent = await recentTicketFor(citizenId);
  if (recent) {
    const note = await contentText(msg);
    await attachNote(recent.id, note);
    await sendText(msg.from, t.followUpAttached(recent.referenceCode), {
      templateKey: "follow_up_attached",
      ticketId: recent.id,
    });
    return { action: "attached", referenceCode: recent.referenceCode };
  }

  return createGrievance(citizenId, msg);
}

// --- helpers -------------------------------------------------------------

async function upsertCitizen(phone: string): Promise<{ citizenId: string; firstContact: boolean }> {
  const existing = await db.select().from(citizens).where(eq(citizens.phoneE164, phone));
  if (existing[0]) return { citizenId: existing[0].id, firstContact: false };
  const [created] = await db
    .insert(citizens)
    .values({ phoneE164: phone, preferredLanguage: "ta" })
    .returning();
  return { citizenId: created.id, firstContact: true };
}

async function recentTicketFor(citizenId: string) {
  const cutoff = new Date(Date.now() - FOLLOW_UP_WINDOW_MS);
  const rows = await db
    .select()
    .from(tickets)
    .where(and(eq(tickets.citizenId, citizenId), gte(tickets.createdAt, cutoff)))
    .orderBy(desc(tickets.createdAt))
    .limit(1);
  return rows[0];
}

async function contentText(msg: NormalizedInbound): Promise<string> {
  if (msg.kind === "text") return msg.text ?? "";
  // Voice follow-up: transcribe so the note carries what they said.
  const audio = await fetchAndStoreAudio(msg.media!.id, "followup");
  const tr = await transcribe(audio, msg.simulated);
  return tr.transcript;
}

async function attachNote(ticketId: string, note: string) {
  const [row] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
  const stamp = new Date().toISOString().slice(11, 16);
  const appended = [row.rawText ?? row.transcript ?? "", `[+${stamp}] ${note}`.trim()]
    .filter(Boolean)
    .join("\n");
  await db.update(tickets).set({ rawText: appended }).where(eq(tickets.id, ticketId));
}

async function createGrievance(citizenId: string, msg: NormalizedInbound): Promise<IntakeOutcome> {
  const referenceCode = await nextReferenceCode();
  const initialText = msg.kind === "text" ? (msg.text ?? "") : "";
  const cat = categorize(initialText); // updated post-ASR for voice

  // Create Issue + Ticket + first StatusEvent atomically.
  const ticketId = await db.transaction(async (tx) => {
    const [issue] = await tx
      .insert(issues)
      .values({
        category: cat.category,
        ward: null,
        summary: initialText.slice(0, 120) || `Voice report ${referenceCode}`,
        reportCount: 1,
        urgency: cat.urgency,
        status: "received",
      })
      .returning();

    const [ticket] = await tx
      .insert(tickets)
      .values({
        referenceCode,
        citizenId,
        issueId: issue.id,
        rawText: msg.kind === "text" ? msg.text : null,
        category: cat.category,
        categorySource: "auto",
        urgency: cat.urgency,
        status: "received",
        ward: null,
        needsReview: msg.kind === "voice", // pending ASR; cleared if confident
      })
      .returning();

    await tx.insert(statusEvents).values({
      issueId: issue.id,
      fromStatus: null,
      toStatus: "received",
      changedBy: "system",
    });

    return ticket.id;
  });

  // Confirmation goes out now — before transcription — within the 10s target.
  await sendText(msg.from, t.confirmation(referenceCode), {
    templateKey: "confirmation",
    ticketId,
  });

  // Text is done. Voice runs ASR + (re)categorisation and updates the ticket.
  if (msg.kind === "text") {
    return {
      action: "created",
      referenceCode,
      category: cat.category,
      urgency: cat.urgency,
      needsReview: false,
      truncated: false,
    };
  }

  return transcribeVoiceTicket(ticketId, referenceCode, msg);
}

async function transcribeVoiceTicket(
  ticketId: string,
  referenceCode: string,
  msg: NormalizedInbound,
): Promise<IntakeOutcome> {
  const truncated = (msg.media?.durationSeconds ?? 0) > MAX_VOICE_SECONDS;
  const audio = await fetchAndStoreAudio(msg.media!.id, referenceCode);
  const tr = await transcribe(audio, msg.simulated);
  const cat = categorize(tr.transcript);
  const needsReview = tr.confidence < NEEDS_REVIEW_THRESHOLD || truncated;

  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, ticketId));

  await db
    .update(tickets)
    .set({
      audioUrl: audio.audioUrl,
      transcript: tr.transcript || null,
      asrConfidence: tr.confidence,
      languageDetected: tr.language,
      category: cat.category,
      urgency: cat.urgency,
      needsReview,
      truncated,
    })
    .where(eq(tickets.id, ticketId));

  // Keep the Issue in sync with what ASR learned (this ticket owns its Issue).
  if (ticket?.issueId) {
    await db
      .update(issues)
      .set({
        category: cat.category,
        urgency: cat.urgency,
        summary: (tr.transcript || `Voice report ${referenceCode}`).slice(0, 120),
      })
      .where(eq(issues.id, ticket.issueId));
  }

  return {
    action: "created",
    referenceCode,
    category: cat.category,
    urgency: cat.urgency,
    needsReview,
    truncated,
  };
}
