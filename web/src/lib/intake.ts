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

import { and, desc, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { citizens, issues, tickets, statusEvents, ticketAttachments, pendingIntakes } from "@/db/schema";
import type { GrievanceFacts } from "@/db/schema";
import { nextReferenceCode, parseReferenceCode } from "@/lib/reference-code";
import { categorizeSmart } from "@/lib/categorize-llm";
import { categorize } from "@/lib/categorize";
import { dedupTicket } from "@/lib/dedup";
import { classifyInbound, isEmergency } from "@/lib/safety";
import { transcribe } from "@/lib/asr";
import { fetchAndStoreAudio, fetchAndStoreMedia } from "@/lib/whatsapp/media";
import { sendText, sendInteractiveList } from "@/lib/whatsapp/client";
import * as t from "@/lib/templates";
import type { TemplateKey } from "@/lib/templates";
import {
  FOLLOW_UP_WINDOW_MS,
  MAX_VOICE_SECONDS,
  NEEDS_REVIEW_THRESHOLD,
  QUIET_WINDOW_MS,
  isDemoTester,
  localityFallbackEnabled,
  safetyLlmEnabled,
} from "@/lib/config";
import {
  matchLocality,
  filterLocalities,
  localityById,
  topLocalities,
  LOCALITY_OTHER,
} from "@/lib/locality";
import type { NormalizedInbound } from "@/lib/whatsapp/types";

// Ticket statuses that still accept a same-number follow-up attach. A reply to a
// resolved/closed ticket is a NEW problem, not more detail on the old one.
const OPEN_TICKET_STATUSES = ["received", "in_progress"] as const;

// How many times a citizen may answer the locality question without a match before
// we stop re-asking and hand the pending row to staff. A bare village name is the
// hardest thing for voice ASR (live finding: Sarvam missed it 3× in a row), so we
// re-offer the tap-list on each miss instead of giving up after one — but cap it
// so a citizen who genuinely can't be located isn't looped forever (and can file a
// different grievance again once released).
const MAX_LOCATION_ATTEMPTS = 3;

export type IntakeOutcome =
  | { action: "created"; referenceCode: string; category: string; urgency: string; needsReview: boolean; truncated: boolean; folded: boolean }
  | { action: "attached"; referenceCode: string }
  | { action: "rejected"; unsupportedType: string }
  | { action: "status_replied"; referenceCode: string; status: string }
  | { action: "status_not_found"; referenceCode: string }
  | { action: "emergency" } // life-safety language -> emergency services, no ticket
  | { action: "demo_refused" } // non-allowlisted number -> demo notice + 1100, no ticket
  | { action: "non_grievance" } // greeting/thanks/spam -> one reply, no ticket
  | { action: "greeted" } // greeting only (no grievance content)
  // Locality-first ticketing (only when LOCALITY_FALLBACK is on):
  | { action: "pending_location" } // new citizen, unlocatable -> held pending, no ticket yet
  | { action: "locality_choosing" } // typed name was ambiguous -> tap-list sent
  | { action: "locality_unresolved" }; // couldn't resolve -> pending kept for staff, no ticket

export async function handleInbound(msg: NormalizedInbound): Promise<IntakeOutcome> {
  const citizen = await upsertCitizen(msg.from);

  // Locality-first ticketing: if this brand-new citizen's grievance is held
  // pending a location (no ticket minted yet), their next message is the ANSWER
  // (a typed/spoken village name or a tap on the list we sent), not a new
  // grievance. Handle it here, before normal routing — on a resolved answer we
  // finally mint the located ticket. A text emergency still wins (checked inside).
  if (localityFallbackEnabled() && citizen.awaitingPendingIntakeId) {
    return handlePendingLocationAnswer(msg, citizen);
  }

  // Unsupported media: one Tamil refusal, no ticket.
  if (msg.kind === "unsupported") {
    await sendText(msg.from, t.unsupportedMedia(), { templateKey: "unsupported_media" });
    return { action: "rejected", unsupportedType: msg.unsupportedType ?? "unknown" };
  }

  // Status check: a text carrying a TN-#### code is a "check my ID" request, not
  // a grievance. Answer with the current status and create no ticket. Checked
  // before greeting/follow-up so forwarding the confirmation message just works.
  if (msg.kind === "text") {
    const code = parseReferenceCode(msg.text);
    if (code) return statusCheckReply(msg.from, code);
  }

  // EMERGENCY (text-level) runs for EVERYONE, before the demo gate — a real
  // person in danger must get emergency numbers, never the demo/1100 notice. A
  // grievance bot must not be the only thing between someone and help. A photo
  // caption is text too, so it is checked here. Voice emergencies are caught
  // post-ASR (below) since we can't read audio here.
  if ((msg.kind === "text" || msg.kind === "image") && isEmergency(msg.text)) {
    await sendText(msg.from, t.emergencyNotice(), { templateKey: "emergency_notice" });
    return { action: "emergency" };
  }

  // DEMO GATE: any number NOT on the allowlist is refused a ticket and pointed
  // to CM Helpline 1100 (CONTEXT.md risk #4). Applies to text AND voice, so a
  // real person's voice note is refused BEFORE we spend ASR on it. Quiet-windowed
  // so a repeat sender isn't pinged every message. (Gate is off when the
  // allowlist is empty — offline dev / simulator; see config.isDemoTester.)
  if (!isDemoTester(msg.from)) {
    await noticeOncePerHour(citizen, msg.from, t.demoNotice(), "demo_notice");
    return { action: "demo_refused" };
  }

  // NON-GRIEVANCE (text-level): a bare greeting / thanks / spam gets one Tamil
  // nudge and no ticket, then we stay quiet for an hour. Conservative — anything
  // not clearly a greeting falls through to a real grievance.
  if (msg.kind === "text" && classifyInbound(msg.text) === "non_grievance") {
    await noticeOncePerHour(citizen, msg.from, t.nonGrievanceReply(), "non_grievance");
    return { action: "non_grievance" };
  }

  // Follow-up within the window attaches to a still-OPEN ticket as a note. A
  // reply to a resolved/closed ticket is a new problem -> falls through to a new
  // ticket instead of reopening a closed one.
  const recent = await recentOpenTicketFor(citizen.citizenId);
  if (recent) {
    // F1 guard: a follow-up that is itself a CONFIDENT grievance in a DIFFERENT
    // category is a new problem, not an elaboration of the open ticket — mint a
    // fresh ticket instead of folding it in (folding would hide e.g. an
    // electricity report inside a water ticket, invisible to staff). Judged only
    // on text/caption we can categorise now with the keyword matcher (no network);
    // voice notes and bare photos carry no such signal here and still attach.
    const followUpText =
      msg.kind === "text" || msg.kind === "image" ? msg.text : undefined;
    const followUpCat = followUpText ? categorize(followUpText).category : null;
    const isDifferentGrievance =
      followUpCat !== null &&
      followUpCat !== "other" &&
      followUpCat !== recent.category;

    if (!isDifferentGrievance) {
      // A photo follow-up stores the image on the existing ticket; its caption (if
      // any) is appended as a note. Text/voice follow-ups append their content.
      if (msg.kind === "image") {
        await storeTicketImage(recent.id, recent.referenceCode, msg);
      }
      const note = await contentText(msg);
      if (note) await attachNote(recent.id, note);
      await sendText(msg.from, t.followUpAttached(recent.referenceCode), {
        templateKey: "follow_up_attached",
        ticketId: recent.id,
      });
      return { action: "attached", referenceCode: recent.referenceCode };
    }
    // Different-category grievance → fall through to a brand-new ticket below.
  }

  return createGrievance(citizen.citizenId, msg, citizen.firstContact);
}

// --- helpers -------------------------------------------------------------

// Answer an inbound status check. Looks up the ticket by its reference code and
// replies with the current status + last-change date (fixed Tamil template,
// never the transcript). Unknown code gets the not-found reply. No ticket is
// created either way.
async function statusCheckReply(from: string, code: string): Promise<IntakeOutcome> {
  const [ticket] = await db.select().from(tickets).where(eq(tickets.referenceCode, code));
  if (!ticket) {
    await sendText(from, t.statusNotFound(code), { templateKey: "status_not_found" });
    return { action: "status_not_found", referenceCode: code };
  }
  await sendText(from, t.statusResult(code, ticket.status, ticket.statusChangedAt), {
    templateKey: "status_check_result",
    ticketId: ticket.id,
  });
  return { action: "status_replied", referenceCode: code, status: ticket.status };
}

interface Citizen {
  citizenId: string;
  firstContact: boolean;
  lastNoticeAt: Date | null;
  awaitingPendingIntakeId: string | null;
}

async function upsertCitizen(phone: string): Promise<Citizen> {
  const existing = await db.select().from(citizens).where(eq(citizens.phoneE164, phone));
  if (existing[0]) {
    return {
      citizenId: existing[0].id,
      firstContact: false,
      lastNoticeAt: existing[0].lastNoticeAt,
      awaitingPendingIntakeId: existing[0].awaitingPendingIntakeId,
    };
  }
  const [created] = await db
    .insert(citizens)
    .values({ phoneE164: phone, preferredLanguage: "ta" })
    .returning();
  return { citizenId: created.id, firstContact: true, lastNoticeAt: null, awaitingPendingIntakeId: null };
}

// Send a no-ticket NOTICE (demo refusal / non-grievance nudge) at most once per
// quiet window, so a spammer or confused sender isn't pinged on every message.
// Records the send time on the citizen. Emergency notices deliberately DON'T go
// through here — life-safety replies are never suppressed.
async function noticeOncePerHour(
  citizen: Citizen,
  phone: string,
  body: string,
  templateKey: TemplateKey,
): Promise<void> {
  if (
    citizen.lastNoticeAt &&
    Date.now() - citizen.lastNoticeAt.getTime() < QUIET_WINDOW_MS
  ) {
    return; // still inside the quiet window — stay silent
  }
  await sendText(phone, body, { templateKey });
  await db
    .update(citizens)
    .set({ lastNoticeAt: new Date() })
    .where(eq(citizens.id, citizen.citizenId));
}

// Most recent OPEN ticket from this number inside the follow-up window. Resolved
// or closed tickets are excluded so a reply to a finished ticket starts fresh.
async function recentOpenTicketFor(citizenId: string) {
  const cutoff = new Date(Date.now() - FOLLOW_UP_WINDOW_MS);
  const rows = await db
    .select()
    .from(tickets)
    .where(
      and(
        eq(tickets.citizenId, citizenId),
        gte(tickets.createdAt, cutoff),
        inArray(tickets.status, OPEN_TICKET_STATUSES as unknown as string[]),
      ),
    )
    .orderBy(desc(tickets.createdAt))
    .limit(1);
  return rows[0];
}

// A citizen's locality is a stable property of where they live — once they've
// told us (on any earlier ticket, via auto-match or the tap-list), we reuse it
// on their next grievance instead of asking again. Returns the ward of their
// most recent warded ticket, or null if we've never learned one. Only consulted
// when the locality fallback is on, so the 4-ward demo/simulator is unaffected.
async function lastKnownLocalityFor(citizenId: string): Promise<string | null> {
  const rows = await db
    .select({ ward: tickets.ward })
    .from(tickets)
    .where(and(eq(tickets.citizenId, citizenId), isNotNull(tickets.ward)))
    .orderBy(desc(tickets.createdAt))
    .limit(1);
  return rows[0]?.ward ?? null;
}

async function contentText(msg: NormalizedInbound): Promise<string> {
  if (msg.kind === "text") return msg.text ?? "";
  // Photo follow-up: the note is just the caption (the image itself is stored
  // as an attachment). We never OCR or describe the photo.
  if (msg.kind === "image") return msg.text ?? "";
  // Voice follow-up: transcribe so the note carries what they said.
  const audio = await fetchAndStoreAudio(msg.media!.id, "followup");
  const tr = await transcribe(audio, msg.simulated);
  return tr.transcript;
}

// Download a photo and record it as an attachment on the ticket. Live: uploaded
// to Supabase Storage. Offline / pre-Storage: a placeholder URL is stored so the
// row exists and the dashboard shows the attachment (it renders only when the
// URL is http(s)). Media is the record — the row is never deleted.
async function storeTicketImage(
  ticketId: string,
  referenceCode: string,
  msg: NormalizedInbound,
): Promise<void> {
  // Best-effort: a photo is worth less than the ticket. If the live Meta
  // download throws (5xx/timeout), we must NOT abort intake — the citizen
  // already has their ID and confirmation, and dedup still needs to run. Losing
  // one photo is acceptable; losing the ticket outcome is not.
  try {
    const stored = await fetchAndStoreMedia(msg.media!.id, "image", referenceCode);
    await db.insert(ticketAttachments).values({
      ticketId,
      kind: "image",
      storageUrl: stored.url,
      mimeType: stored.mimeType ?? msg.media!.mimeType ?? null,
      caption: msg.text ?? null,
    });
  } catch (err) {
    console.error(`[intake] photo attach failed for ${referenceCode}:`, err);
  }
}

async function attachNote(ticketId: string, note: string) {
  const [row] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
  const stamp = new Date().toISOString().slice(11, 16);
  const appended = [row.rawText ?? row.transcript ?? "", `[+${stamp}] ${note}`.trim()]
    .filter(Boolean)
    .join("\n");
  await db.update(tickets).set({ rawText: appended }).where(eq(tickets.id, ticketId));
}

// The resolved grievance content — media already fetched+stored, ASR already
// run — independent of whether it becomes a ticket now (located) or is held
// pending a location. Minting later re-fetches nothing. `matchWard` is the
// locality auto-detected from the text/transcript; `isEmergency` is set for a
// voice note whose life-safety language is only readable post-ASR.
interface GrievanceFields {
  kind: string; // text | voice | image
  summaryText: string; // drives the Issue summary + locality auto-match
  rawText: string | null; // typed body / photo caption, stored on the ticket
  audioUrl: string | null;
  transcript: string | null;
  asrConfidence: number | null;
  languageDetected: string | null;
  imageStorageUrl: string | null;
  imageMime: string | null;
  imageCaption: string | null;
  category: string;
  urgency: string;
  aiSummary: string | null; // semantic-intake summary; null on keyword fallback
  aiFacts: GrievanceFacts | null; // semantic-intake extracted facts; null on fallback
  needsReview: boolean;
  truncated: boolean;
}
interface PreparedGrievance {
  fields: GrievanceFields;
  matchWard: string | null;
  isEmergency: boolean;
}

async function createGrievance(
  citizenId: string,
  msg: NormalizedInbound,
  firstContact: boolean,
): Promise<IntakeOutcome> {
  // Resolve the grievance first (ASR for voice, fetch the photo) so we know its
  // locality status BEFORE deciding whether a ticket may be created.
  const prep = await prepareGrievance(msg);

  // Locate it: a simulator-supplied ward wins; else auto-match the text/transcript;
  // else reuse a locality the citizen gave on an earlier ticket.
  const ward =
    msg.ward ??
    prep.matchWard ??
    (localityFallbackEnabled() ? await lastKnownLocalityFor(citizenId) : null);

  // Locality-first rule (docs/ideas/locality-first-ticketing.md): when the
  // fallback is on and we STILL don't know where the problem is, we do NOT create
  // a ticket — the grievance is held pending and we ask the locality first. When
  // the fallback is off (4-ward demo / simulator) a null ward just makes a
  // locality-less ticket, as before.
  const pending = localityFallbackEnabled() && ward === null;

  // First-contact greeting (smooth-onboarding). On the PENDING path the greeting
  // is folded into the locality list body instead — one bubble, not greeting +
  // ask stacked — so we only send the standalone hello when a ticket is minting.
  if (firstContact && !pending) {
    await sendText(msg.from, t.greeting(), { templateKey: "greeting" });
  }

  // Voice emergency is only detectable post-ASR. Life-safety wins: point them at
  // emergency services now. We still record the grievance (mint or pending) so
  // the office keeps the report.
  if (prep.isEmergency) {
    await sendText(msg.from, t.emergencyNotice(), { templateKey: "emergency_notice" });
  }

  if (pending) {
    return holdPendingIntake(citizenId, msg.from, prep.fields, firstContact);
  }

  return mintTicket(citizenId, msg.from, prep.fields, ward);
}

// Resolve an inbound grievance into GrievanceFields: transcribe a voice note,
// fetch+store a photo (so it survives even if the grievance is held pending),
// categorise, and auto-match the locality. Text/image emergencies are handled
// before this runs; a voice emergency is flagged here (only readable post-ASR).
async function prepareGrievance(msg: NormalizedInbound): Promise<PreparedGrievance> {
  if (msg.kind === "voice") {
    const truncated = (msg.media?.durationSeconds ?? 0) > MAX_VOICE_SECONDS;
    const audio = await fetchAndStoreAudio(msg.media!.id, "voice");
    const tr = await transcribe(audio, msg.simulated);
    const cat = await categorizeSmart(tr.transcript);
    const needsReview = tr.confidence < NEEDS_REVIEW_THRESHOLD || truncated;
    return {
      fields: {
        kind: "voice",
        summaryText: tr.transcript,
        rawText: null,
        audioUrl: audio.audioUrl,
        transcript: tr.transcript || null,
        asrConfidence: tr.confidence,
        languageDetected: tr.language,
        imageStorageUrl: null,
        imageMime: null,
        imageCaption: null,
        category: cat.category,
        urgency: cat.urgency,
        aiSummary: cat.summary,
        aiFacts: cat.facts,
        needsReview,
        truncated,
      },
      matchWard: matchLocality(tr.transcript)?.id ?? null,
      // Keyword floor OR the gated LLM read (F4 part 2). For voice this is the
      // only emergency check — the pre-gate one can't see the transcript.
      isEmergency: isEmergency(tr.transcript) || (safetyLlmEnabled() && cat.emergency),
    };
  }

  // Text or (captioned/bare) image. A bare photo can't be keyword-categorised, so
  // it lands as an "Other" needs-review row; a captioned photo behaves like text.
  const body = msg.text ?? "";
  const bareImage = msg.kind === "image" && !body.trim();
  const cat = await categorizeSmart(body);

  let imageStorageUrl: string | null = null;
  let imageMime: string | null = null;
  if (msg.kind === "image") {
    // Fetch+store the photo now (best-effort) so it's preserved even if we hold
    // the grievance pending a location. A failed download must not abort intake.
    try {
      const stored = await fetchAndStoreMedia(msg.media!.id, "image", "pending");
      imageStorageUrl = stored.url;
      imageMime = stored.mimeType ?? msg.media!.mimeType ?? null;
    } catch (err) {
      console.error("[intake] image fetch failed during prepare:", err);
    }
  }

  return {
    fields: {
      kind: msg.kind,
      summaryText: body,
      rawText: body || null,
      audioUrl: null,
      transcript: null,
      asrConfidence: null,
      languageDetected: null,
      imageStorageUrl,
      imageMime,
      imageCaption: msg.kind === "image" ? (msg.text ?? null) : null,
      category: cat.category,
      urgency: cat.urgency,
      aiSummary: cat.summary,
      aiFacts: cat.facts,
      needsReview: bareImage,
      truncated: false,
    },
    matchWard: matchLocality(body)?.id ?? null,
    // The pre-gate keyword check already caught a keyword text/image emergency;
    // this adds the gated LLM read (F4 part 2) for phrasings keywords miss.
    isEmergency: safetyLlmEnabled() && cat.emergency,
  };
}

// Create the located Issue + Ticket + first StatusEvent, link any stored photo,
// send the full confirmation (carries the TN + forward-to-check line), then run
// dedup so a matching cluster folds. Every ticket reaching here HAS a location
// (locality-first) or the fallback is off. Shared by the fresh-grievance path
// and the pending->answered path.
async function mintTicket(
  citizenId: string,
  from: string,
  f: GrievanceFields,
  ward: string | null,
): Promise<IntakeOutcome> {
  const referenceCode = await nextReferenceCode();
  const summaryFallback =
    f.kind === "image"
      ? `Photo report ${referenceCode}`
      : f.kind === "voice"
        ? `Voice report ${referenceCode}`
        : `Report ${referenceCode}`;
  const summary = f.summaryText.trim().slice(0, 120) || summaryFallback;

  const ticketId = await db.transaction(async (tx) => {
    const [issue] = await tx
      .insert(issues)
      .values({
        category: f.category,
        ward,
        summary,
        reportCount: 1,
        urgency: f.urgency,
        status: "received",
      })
      .returning();

    const [ticket] = await tx
      .insert(tickets)
      .values({
        referenceCode,
        citizenId,
        issueId: issue.id,
        rawText: f.rawText,
        audioUrl: f.audioUrl,
        transcript: f.transcript,
        asrConfidence: f.asrConfidence,
        languageDetected: f.languageDetected,
        category: f.category,
        categorySource: "auto",
        urgency: f.urgency,
        aiSummary: f.aiSummary,
        aiFacts: f.aiFacts,
        status: "received",
        ward,
        needsReview: f.needsReview,
        truncated: f.truncated,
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

  // Link the photo (already fetched+stored in prepare). A null url means the
  // download failed earlier — the ticket still stands.
  if (f.imageStorageUrl) {
    await db.insert(ticketAttachments).values({
      ticketId,
      kind: "image",
      storageUrl: f.imageStorageUrl,
      mimeType: f.imageMime,
      caption: f.imageCaption,
    });
  }

  await sendText(from, t.confirmation(referenceCode), {
    templateKey: "confirmation",
    ticketId,
  });

  const dedup = await dedupTicket(ticketId);
  return {
    action: "created",
    referenceCode,
    category: f.category,
    urgency: f.urgency,
    needsReview: f.needsReview,
    truncated: f.truncated,
    folded: dedup.folded,
  };
}

// --- Locality-first ticketing --------------------------------------------

// Hold the prepared grievance as a pending_intakes row (NO ticket, NO TN),
// remember it on the citizen, and ask the locality. Their next message is read
// as the answer (handlePendingLocationAnswer). The first-contact greeting has
// already gone out; this ask acknowledges receipt WITHOUT a number.
async function holdPendingIntake(
  citizenId: string,
  from: string,
  f: GrievanceFields,
  firstContact: boolean,
): Promise<IntakeOutcome> {
  const [row] = await db
    .insert(pendingIntakes)
    .values({
      citizenId,
      kind: f.kind,
      rawText: f.rawText,
      audioUrl: f.audioUrl,
      transcript: f.transcript,
      asrConfidence: f.asrConfidence,
      languageDetected: f.languageDetected,
      imageStorageUrl: f.imageStorageUrl,
      imageMime: f.imageMime,
      imageCaption: f.imageCaption,
      category: f.category,
      urgency: f.urgency,
      aiSummary: f.aiSummary,
      aiFacts: f.aiFacts,
      needsReview: f.needsReview,
      truncated: f.truncated,
    })
    .returning();
  await db
    .update(citizens)
    .set({ awaitingPendingIntakeId: row.id })
    .where(eq(citizens.id, citizenId));

  // Smooth-onboarding B: ask locality as a TAP-OR-SPEAK interactive list, not a
  // bare open question. The greeting is folded into the body on first contact so a
  // brand-new citizen gets one bubble, not two.
  await sendLocalityList(from, t.localityFirstListBody(firstContact));
  return { action: "pending_location" };
}

// Send the locality tap-list: the most likely villages (by booth count) + an
// "my area isn't here" escape row. Taps are optional — the citizen can still just
// SPEAK/type their village; any answer, or the escape row, is read by
// handlePendingLocationAnswer. Reused for the first ask AND the re-ask on a miss.
async function sendLocalityList(from: string, body: string): Promise<void> {
  await sendInteractiveList(from, {
    templateKey: "locality_ask_first",
    body,
    buttonText: "பகுதி தேர்வு",
    rows: [
      ...topLocalities(9).map((l) => ({ id: l.id, title: l.ta || l.en, description: l.en })),
      { id: LOCALITY_OTHER, title: t.localityOtherRowTitle() },
    ],
  });
}

// The brand-new citizen's reply to the first-time locality question: a tapped
// list row (id = locality id), or a typed/spoken village name matched against
// the gazetteer. On a resolved locality we MINT the located ticket from the held
// pending row (the TN is created now). Ambiguous typed name -> tap-list, keep
// waiting. Unrecognised -> keep the pending row for staff, stop waiting. A text
// emergency still wins.
async function handlePendingLocationAnswer(
  msg: NormalizedInbound,
  citizen: Citizen,
): Promise<IntakeOutcome> {
  const pendingId = citizen.awaitingPendingIntakeId!;
  const [pending] = await db
    .select()
    .from(pendingIntakes)
    .where(eq(pendingIntakes.id, pendingId));
  if (!pending) {
    // The row is gone (e.g. staff already located+converted it). Nothing to answer.
    await clearAwaitingPending(citizen.citizenId);
    return { action: "locality_unresolved" };
  }

  // A tap on the list we sent carries the locality id directly.
  if (msg.kind === "interactive") {
    // The "my area isn't here" escape row: don't mint a wrong village — send the
    // open voice/text ask and keep waiting for their spoken/typed answer.
    if (msg.interactiveReplyId === LOCALITY_OTHER) {
      await sendText(msg.from, t.localityAskFirst(), { templateKey: "locality_ask_first" });
      return { action: "locality_choosing" };
    }
    const loc = localityById(msg.interactiveReplyId);
    return loc
      ? mintFromPending(msg.from, citizen, pending, loc.id)
      : giveUpPending(msg.from, citizen);
  }

  // Otherwise read the answer (typed, photo caption, or transcribed voice).
  const answer = await contentText(msg);

  // Life-safety wins, even mid-question. Keep the pending row (grievance not lost)
  // and point the citizen at emergency services.
  if (answer && isEmergency(answer)) {
    await clearAwaitingPending(citizen.citizenId);
    await sendText(msg.from, t.emergencyNotice(), { templateKey: "emergency_notice" });
    return { action: "emergency" };
  }

  const m = matchLocality(answer);
  if (m) return mintFromPending(msg.from, citizen, pending, m.id);

  const candidates = filterLocalities(answer, 10);
  if (candidates.length === 1) {
    return mintFromPending(msg.from, citizen, pending, candidates[0].id);
  }
  if (candidates.length >= 2) {
    // Ambiguous typed name -> offer the matches as a tap-list, keep waiting.
    await sendInteractiveList(msg.from, {
      templateKey: "locality_choose",
      body: t.localityChoose(),
      buttonText: "பகுதி",
      // Tamil name as the tappable title; English underneath as a recognition aid.
      rows: candidates.map((c) => ({ id: c.id, title: c.ta || c.en, description: c.en })),
    });
    return { action: "locality_choosing" };
  }
  // No match at all. DON'T give up after one miss — re-offer the tap-list so the
  // citizen can tap their village instead of fighting voice ASR on a proper noun
  // (the live B-session finding). Only after MAX_LOCATION_ATTEMPTS misses do we
  // hand the pending row to staff.
  return retryOrGiveUp(msg.from, citizen, pending);
}

// A locality answer didn't match. Re-offer the tap-list (with an apology) and keep
// waiting, unless the citizen has now missed MAX_LOCATION_ATTEMPTS times — then
// stop re-asking and hand the pending row to staff (giveUpPending keeps the row).
async function retryOrGiveUp(
  from: string,
  citizen: Citizen,
  pending: typeof pendingIntakes.$inferSelect,
): Promise<IntakeOutcome> {
  const attempts = pending.locationAttempts + 1;
  if (attempts >= MAX_LOCATION_ATTEMPTS) {
    return giveUpPending(from, citizen);
  }
  await db
    .update(pendingIntakes)
    .set({ locationAttempts: attempts })
    .where(eq(pendingIntakes.id, pending.id));
  await sendLocalityList(from, t.localityRetry());
  return { action: "locality_choosing" };
}

// Mint the located ticket from a held pending row (the TN is created now), then
// delete the pending row and stop waiting. dedup runs inside mintTicket, so a
// matching cluster still folds.
async function mintFromPending(
  from: string,
  citizen: Citizen,
  pending: typeof pendingIntakes.$inferSelect,
  localityId: string,
): Promise<IntakeOutcome> {
  const outcome = await mintTicket(citizen.citizenId, from, fieldsFromPending(pending), localityId);
  await db.delete(pendingIntakes).where(eq(pendingIntakes.id, pending.id));
  await clearAwaitingPending(citizen.citizenId);
  return outcome;
}

// Map a stored pending_intakes row back to the GrievanceFields mintTicket needs.
function fieldsFromPending(pending: typeof pendingIntakes.$inferSelect): GrievanceFields {
  return {
    kind: pending.kind,
    summaryText: pending.transcript ?? pending.rawText ?? "",
    rawText: pending.rawText,
    audioUrl: pending.audioUrl,
    transcript: pending.transcript,
    asrConfidence: pending.asrConfidence,
    languageDetected: pending.languageDetected,
    imageStorageUrl: pending.imageStorageUrl,
    imageMime: pending.imageMime,
    imageCaption: pending.imageCaption,
    category: pending.category,
    urgency: pending.urgency,
    aiSummary: pending.aiSummary,
    aiFacts: pending.aiFacts,
    needsReview: pending.needsReview,
    truncated: pending.truncated,
  };
}

// Staff-side: locate a held pending intake from the dashboard queue and mint its
// located ticket — the citizen finally gets their TN + confirmation. Used for the
// never-answered tail (a citizen who never told us their area). Validates the
// locality, mints, deletes the pending row, and clears the citizen's awaiting
// flag if it still pointed here.
export async function convertPendingIntake(
  pendingId: string,
  localityId: string,
): Promise<{ ok: boolean; referenceCode?: string; error?: string }> {
  if (!localityById(localityId)) return { ok: false, error: "Unknown locality." };
  const [pending] = await db
    .select()
    .from(pendingIntakes)
    .where(eq(pendingIntakes.id, pendingId));
  if (!pending) return { ok: false, error: "Pending intake not found." };
  const [citizen] = await db
    .select()
    .from(citizens)
    .where(eq(citizens.id, pending.citizenId));
  if (!citizen) return { ok: false, error: "Citizen not found." };

  const outcome = await mintTicket(
    pending.citizenId,
    citizen.phoneE164,
    fieldsFromPending(pending),
    localityId,
  );
  await db.delete(pendingIntakes).where(eq(pendingIntakes.id, pending.id));
  if (citizen.awaitingPendingIntakeId === pending.id) {
    await db
      .update(citizens)
      .set({ awaitingPendingIntakeId: null })
      .where(eq(citizens.id, citizen.id));
  }
  return {
    ok: true,
    referenceCode: outcome.action === "created" ? outcome.referenceCode : undefined,
  };
}

// Locality-first: an unrecognised answer must NOT create a locality-less ticket.
// Keep the pending row so staff can locate it from the "pending location" queue,
// stop reading this citizen's messages as answers (their next one is a fresh
// grievance), and tell them the office will follow up.
async function giveUpPending(from: string, citizen: Citizen): Promise<IntakeOutcome> {
  await clearAwaitingPending(citizen.citizenId);
  await sendText(from, t.localityNotFound(), { templateKey: "locality_not_found" });
  return { action: "locality_unresolved" };
}

async function clearAwaitingPending(citizenId: string): Promise<void> {
  await db
    .update(citizens)
    .set({ awaitingPendingIntakeId: null })
    .where(eq(citizens.id, citizenId));
}
