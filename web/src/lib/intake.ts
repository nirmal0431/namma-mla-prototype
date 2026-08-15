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
import { citizens, issues, tickets, statusEvents, ticketAttachments } from "@/db/schema";
import { nextReferenceCode, parseReferenceCode } from "@/lib/reference-code";
import { categorize } from "@/lib/categorize";
import { dedupTicket } from "@/lib/dedup";
import { classifyInbound, isEmergency } from "@/lib/safety";
import { transcribe } from "@/lib/asr/sarvam";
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
} from "@/lib/config";
import { matchLocality, filterLocalities, localityById } from "@/lib/locality";
import type { NormalizedInbound } from "@/lib/whatsapp/types";

// Ticket statuses that still accept a same-number follow-up attach. A reply to a
// resolved/closed ticket is a NEW problem, not more detail on the old one.
const OPEN_TICKET_STATUSES = ["received", "in_progress"] as const;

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
  // Locality-on-Tap fallback (only when LOCALITY_FALLBACK is on):
  | { action: "locality_set"; ticketReferenceCode: string; localityId: string } // answer resolved -> ward set
  | { action: "locality_choosing" } // typed name was ambiguous -> tap-list sent
  | { action: "locality_unresolved" }; // couldn't resolve -> staff will assign

export async function handleInbound(msg: NormalizedInbound): Promise<IntakeOutcome> {
  const citizen = await upsertCitizen(msg.from);

  // Locality-on-Tap fallback: if we asked this citizen which village their last
  // ticket was in, their next message is the ANSWER (a typed name or a tap on the
  // list we sent), not a new grievance. Handle it here, before normal routing.
  // A text emergency still wins (checked inside).
  if (localityFallbackEnabled() && citizen.awaitingLocalityTicketId) {
    return handleLocalityAnswer(msg, citizen);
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

  // First contact gets the greeting explaining what the number does. We still
  // process the grievance they sent in the same message.
  if (citizen.firstContact) {
    await sendText(msg.from, t.greeting(), { templateKey: "greeting" });
  }

  // Follow-up within the window attaches to a still-OPEN ticket as a note. A
  // reply to a resolved/closed ticket is a new problem -> falls through to a new
  // ticket instead of reopening a closed one.
  const recent = await recentOpenTicketFor(citizen.citizenId);
  if (recent) {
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

  return createGrievance(citizen.citizenId, msg);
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
  awaitingLocalityTicketId: string | null;
}

async function upsertCitizen(phone: string): Promise<Citizen> {
  const existing = await db.select().from(citizens).where(eq(citizens.phoneE164, phone));
  if (existing[0]) {
    return {
      citizenId: existing[0].id,
      firstContact: false,
      lastNoticeAt: existing[0].lastNoticeAt,
      awaitingLocalityTicketId: existing[0].awaitingLocalityTicketId,
    };
  }
  const [created] = await db
    .insert(citizens)
    .values({ phoneE164: phone, preferredLanguage: "ta" })
    .returning();
  return { citizenId: created.id, firstContact: true, lastNoticeAt: null, awaitingLocalityTicketId: null };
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

async function createGrievance(citizenId: string, msg: NormalizedInbound): Promise<IntakeOutcome> {
  const referenceCode = await nextReferenceCode();
  // For text and a captioned photo, the caption/body is the grievance text and
  // drives categorisation. A voice note has no text yet (set post-ASR).
  const initialText = msg.kind === "voice" ? "" : (msg.text ?? "");
  const cat = categorize(initialText); // updated post-ASR for voice

  // Locality auto-detect: the citizen usually names their village in the message.
  // A simulator-supplied ward wins; otherwise recognise it from the text. If we
  // still don't know it but the citizen told us on an earlier ticket, reuse that
  // (a home locality doesn't change between grievances) rather than re-asking.
  // Voice has no text yet, so its locality is detected post-ASR
  // (transcribeVoiceTicket). Best-effort — null just means the ticket stays
  // locality-less (as before), and we ask.
  const ward =
    msg.ward ??
    matchLocality(initialText)?.id ??
    (localityFallbackEnabled() ? await lastKnownLocalityFor(citizenId) : null);

  // A bare photo (no caption) can't be keyword-categorised, so it lands as an
  // "Other" needs-review ticket — staff open the photo to triage it. A captioned
  // photo behaves like text. Voice is needs-review until ASR clears it.
  const bareImage = msg.kind === "image" && !initialText.trim();
  const needsReview = msg.kind === "voice" || bareImage;

  const summaryFallback =
    msg.kind === "image" ? `Photo report ${referenceCode}` : `Voice report ${referenceCode}`;

  // Create Issue + Ticket + first StatusEvent atomically.
  const ticketId = await db.transaction(async (tx) => {
    const [issue] = await tx
      .insert(issues)
      .values({
        category: cat.category,
        ward,
        summary: initialText.slice(0, 120) || summaryFallback,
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
        rawText: initialText || null,
        category: cat.category,
        categorySource: "auto",
        urgency: cat.urgency,
        status: "received",
        ward,
        needsReview, // pending ASR (voice) or staff photo triage (bare image)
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
  // If a locality question is about to follow (fallback on, locality not yet
  // known), send the SHORT receipt and let the closing message carry the
  // "forward to check status" line, so the last bubble is the forwardable one.
  // For voice, locality is decided post-ASR, so treat a null ward as "will ask"
  // whenever the fallback is on. Text/photo know their ward here.
  const willAskLocality = localityFallbackEnabled() && ward === null;
  await sendText(
    msg.from,
    willAskLocality ? t.confirmationShort(referenceCode) : t.confirmation(referenceCode),
    { templateKey: willAskLocality ? "confirmation_short" : "confirmation", ticketId },
  );

  // Voice defers dedup until after ASR, when its category is actually known.
  if (msg.kind === "voice") {
    return transcribeVoiceTicket(ticketId, referenceCode, msg);
  }

  // Photo: store the image, then dedup (category is known now).
  if (msg.kind === "image") {
    await storeTicketImage(ticketId, referenceCode, msg);
  }

  // Text / captioned photo: category is settled, run dedup immediately.
  const dedup = await dedupTicket(ticketId);
  // No locality recognised in the text -> ask (locality-on-tap fallback).
  await askLocalityIfNeeded(msg.from, citizenId, ticketId, ward);
  return {
    action: "created",
    referenceCode,
    category: cat.category,
    urgency: cat.urgency,
    needsReview,
    truncated: false,
    folded: dedup.folded,
  };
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

  // Locality is only detectable now, from the transcript. Keep any ward already
  // set (e.g. by the simulator at creation); otherwise recognise it from what she
  // said, or reuse a locality she gave on an earlier ticket instead of re-asking.
  // Set before dedup so a warded fold can fire.
  const ward =
    ticket?.ward ??
    matchLocality(tr.transcript)?.id ??
    (localityFallbackEnabled() && ticket
      ? await lastKnownLocalityFor(ticket.citizenId)
      : null);

  await db
    .update(tickets)
    .set({
      audioUrl: audio.audioUrl,
      transcript: tr.transcript || null,
      asrConfidence: tr.confidence,
      languageDetected: tr.language,
      category: cat.category,
      urgency: cat.urgency,
      ward,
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
        ward,
        summary: (tr.transcript || `Voice report ${referenceCode}`).slice(0, 120),
      })
      .where(eq(issues.id, ticket.issueId));
  }

  // Category is settled now — fold into a matching open cluster if one exists.
  const dedup = await dedupTicket(ticketId);

  // Voice emergency is only detectable after transcription. The ticket already
  // exists (this is an allowlisted tester), but life-safety still wins: also send
  // the emergency-services reply so the citizen is pointed at real help.
  if (isEmergency(tr.transcript)) {
    await sendText(msg.from, t.emergencyNotice(), { templateKey: "emergency_notice" });
  } else if (ticket) {
    if (localityFallbackEnabled() && ward !== null) {
      // Locality auto-detected post-ASR: the fast receipt was the SHORT variant
      // (we didn't know the locality yet), so close with the forward-to-check
      // line now. (ward === null -> we ask instead; localitySaved closes it.
      // Fallback off -> the full receipt already carried the line.)
      await sendText(msg.from, t.statusCheckHint(referenceCode), {
        templateKey: "status_check_hint",
        ticketId,
      });
    } else {
      // No locality recognised in the transcript -> ask (locality-on-tap fallback).
      await askLocalityIfNeeded(msg.from, ticket.citizenId, ticketId, ward);
    }
  }

  return {
    action: "created",
    referenceCode,
    category: cat.category,
    urgency: cat.urgency,
    needsReview,
    truncated,
    folded: dedup.folded,
  };
}

// --- Locality-on-Tap fallback -------------------------------------------

// After a grievance whose locality we couldn't recognise, ask the citizen which
// village it is and remember which ticket the question is about, so their next
// message is read as the answer. Gated: no-op unless LOCALITY_FALLBACK is on or a
// locality was already set.
async function askLocalityIfNeeded(
  to: string,
  citizenId: string,
  ticketId: string,
  ward: string | null,
): Promise<void> {
  if (!localityFallbackEnabled() || ward) return;
  await db
    .update(citizens)
    .set({ awaitingLocalityTicketId: ticketId })
    .where(eq(citizens.id, citizenId));
  await sendText(to, t.localityAsk(), { templateKey: "locality_ask", ticketId });
}

// The citizen's reply to the locality question: a tapped list row (id = locality
// id), or a typed/spoken village name we match against the gazetteer.
async function handleLocalityAnswer(
  msg: NormalizedInbound,
  citizen: Citizen,
): Promise<IntakeOutcome> {
  const ticketId = citizen.awaitingLocalityTicketId!;

  // A tap on the list we sent carries the locality id directly.
  if (msg.kind === "interactive") {
    const loc = localityById(msg.interactiveReplyId);
    return loc
      ? setLocalityOnTicket(msg.from, citizen.citizenId, ticketId, loc.id)
      : unresolveLocality(msg.from, citizen.citizenId, ticketId);
  }

  // Otherwise read the answer text (typed, photo caption, or transcribed voice).
  const answer = await contentText(msg);

  // Life-safety still wins, even mid-question.
  if (answer && isEmergency(answer)) {
    await clearAwaiting(citizen.citizenId);
    await sendText(msg.from, t.emergencyNotice(), { templateKey: "emergency_notice" });
    return { action: "emergency" };
  }

  const m = matchLocality(answer);
  if (m) return setLocalityOnTicket(msg.from, citizen.citizenId, ticketId, m.id);

  const candidates = filterLocalities(answer, 10);
  if (candidates.length === 1) {
    return setLocalityOnTicket(msg.from, citizen.citizenId, ticketId, candidates[0].id);
  }
  if (candidates.length >= 2) {
    // Ambiguous typed name -> offer the matches as a tap-list, keep awaiting.
    await sendInteractiveList(msg.from, {
      templateKey: "locality_choose",
      ticketId,
      body: t.localityChoose(),
      buttonText: "பகுதி",
      // Tamil name as the tappable title; English underneath as a recognition aid.
      rows: candidates.map((c) => ({ id: c.id, title: c.ta || c.en, description: c.en })),
    });
    return { action: "locality_choosing" };
  }
  // Nothing matched -> stop asking; staff will assign the locality.
  return unresolveLocality(msg.from, citizen.citizenId, ticketId);
}

// Write the locality onto the ticket (and its still-singleton Issue), re-run
// dedup now that the ward is known (so a warded fold can finally fire), confirm
// to the citizen, and stop awaiting. dedup is only re-run for a singleton ticket:
// a ticket already folded into a shared Issue must not trigger dedup's
// singleton-deletion on that shared parent.
async function setLocalityOnTicket(
  to: string,
  citizenId: string,
  ticketId: string,
  localityId: string,
): Promise<IntakeOutcome> {
  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
  if (!ticket) {
    await clearAwaiting(citizenId);
    return { action: "locality_unresolved" };
  }

  await db.update(tickets).set({ ward: localityId }).where(eq(tickets.id, ticketId));

  let singleton = false;
  if (ticket.issueId) {
    const siblings = await db.select().from(tickets).where(eq(tickets.issueId, ticket.issueId));
    singleton = siblings.length === 1;
    if (singleton) {
      await db.update(issues).set({ ward: localityId }).where(eq(issues.id, ticket.issueId));
    }
  }
  if (singleton) await dedupTicket(ticketId); // may fold into the warded cluster

  const loc = localityById(localityId);
  await sendText(to, t.localitySaved(loc?.ta ?? localityId, ticket.referenceCode), {
    templateKey: "locality_saved",
    ticketId,
  });
  await clearAwaiting(citizenId);
  return { action: "locality_set", ticketReferenceCode: ticket.referenceCode, localityId };
}

async function unresolveLocality(
  to: string,
  citizenId: string,
  ticketId: string,
): Promise<IntakeOutcome> {
  await clearAwaiting(citizenId);
  await sendText(to, t.localityNotFound(), { templateKey: "locality_not_found", ticketId });
  return { action: "locality_unresolved" };
}

async function clearAwaiting(citizenId: string): Promise<void> {
  await db
    .update(citizens)
    .set({ awaitingLocalityTicketId: null })
    .where(eq(citizens.id, citizenId));
}
