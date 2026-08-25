// Fixed Tamil message templates. CONTEXT.md rule: no LLM-generated text is ever
// sent to a citizen, and we NEVER echo the ASR transcript back ("you said: X").
// Every citizen-facing string lives here, with only the ticket ID and status
// substituted in. Keep them short — Lakshmi reads Tamil slowly.
//
// Each template has a stable `key` (logged on OutboundMessage.templateKey) so we
// can prove exactly what was sent. English glosses are comments for us, never
// sent.

import { officeName } from "@/lib/config";

export type TemplateKey =
  | "greeting" // first contact, explains what the number does
  | "confirmation" // receipt + ticket ID + forward-to-check, sent within 10s (no locality Q follows)
  | "confirmation_short" // fast receipt + ticket ID only, when a locality Q follows
  | "status_check_hint" // closing forward-to-check line when the receipt was the short variant
  | "unsupported_media" // only text and voice are supported
  | "follow_up_attached" // a quick follow-up was added to the same ticket
  | "status_update" // auto-sent when staff change the Issue status
  | "status_check_result" // reply to an inbound "check my ID" message
  | "status_not_found" // that ID was not recognised
  | "demo_notice" // Phase 5: this is a demo number; real grievances -> 1100
  | "emergency_notice" // Phase 5: life-safety language -> emergency services
  | "non_grievance" // Phase 5: greeting/thanks/spam, one reply, no ticket
  // Phase 7: staff one-tap canned replies. FIXED strings, one tap, no free
  // typing — keeps the "no LLM/free text to a citizen" rule and never makes a
  // promise. Staff send these from the dashboard; each is logged like any other
  // outbound so there's a full record of what was said.
  | "reply_need_location"
  | "reply_forwarded_dept"
  | "reply_acknowledged"
  // Locality-on-Tap fallback: asked when a grievance came in without a detected
  // locality; the citizen replies with their village name or taps a list row.
  | "locality_ask"
  | "locality_ask_first" // locality-first: asked BEFORE any ticket exists (no TN yet)
  | "locality_choose"
  | "locality_saved"
  | "locality_not_found";

// First-contact welcome. IMPORTANT: it fires AFTER the grievance has been
// processed (a bare greeting on its own gets the non_grievance nudge, not this),
// so it must NOT instruct the citizen to "send your problem and area" — they just
// did, and are already getting a TN or a locality question. An earlier reword did
// exactly that and it read like the bot ignored the message and re-asked for the
// location it had already captured (live Phone-C finding). Keep it a plain
// informational welcome: what the line is, and that voice or text both work.
export function greeting(): string {
  return [
    `வணக்கம்! இது ${officeName()} புகார் பதிவு எண்.`,
    "தண்ணீர், மின்சாரம், சாலை, சாக்கடை போன்ற பொதுச் சிக்கல்களை இங்கே தமிழில் குரல் பதிவாகவோ எழுத்தாகவோ அளிக்கலாம்.",
  ].join("\n");
}

// Receipt confirmation. Contains the ID and tells them how to check status —
// by FORWARDING this whole message back, not by typing the number. Our target
// user sent a voice note precisely because she doesn't type; asking her to
// re-type "TN-2451" would reintroduce the literacy barrier (staffer-interview
// finding). The status-check parser reads the code out of the forwarded text,
// so a forward/reply just works. Confirms RECEIPT, not comprehension — no
// transcript echoed.
export function confirmation(referenceCode: string): string {
  return [
    `உங்கள் புகார் பதிவாகிவிட்டது.`,
    `உங்கள் எண்: ${referenceCode}`,
    `நிலையை அறிய, இந்தச் செய்தியை எங்களுக்கு Forward செய்யுங்கள்.`,
  ].join("\n");
}

// Short receipt used when a locality question is about to follow: reassurance +
// number only, WITHOUT the "forward to check status" line. That instruction rides
// on the CLOSING message instead (localitySaved / statusCheckHint), so the last
// thing the citizen keeps in the thread is the forwardable, actionable one — not
// a dead-end "locality noted" bubble with no code on it.
export function confirmationShort(referenceCode: string): string {
  return [`உங்கள் புகார் பதிவாகிவிட்டது.`, `உங்கள் எண்: ${referenceCode}`].join("\n");
}

// Closing status-check instruction, sent as the LAST message when the fast
// receipt was the short (no-forward) variant but no locality question followed —
// e.g. a voice note whose locality we auto-detected post-ASR. Carries the code so
// forwarding THIS message checks status.
export function statusCheckHint(referenceCode: string): string {
  return [
    `உங்கள் எண்: ${referenceCode}`,
    `நிலையை அறிய, இந்தச் செய்தியை எங்களுக்கு Forward செய்யுங்கள்.`,
  ].join("\n");
}

// Reply for video / documents / stickers / location. Photos ARE supported since
// Phase 7 (a captioned photo is a grievance, a bare photo a needs-review ticket),
// so the accepted list here names text, voice, AND photo — telling a citizen a
// photo won't work would suppress a report that actually would.
export function unsupportedMedia(): string {
  return "மன்னிக்கவும், உரை, குரல் பதிவு மற்றும் புகைப்படம் மட்டுமே ஏற்கப்படும். உங்கள் பிரச்சினையை தமிழில் பேசி அல்லது எழுதி அனுப்பவும்.";
}

// A follow-up within the window was attached to the existing ticket. No new ID.
export function followUpAttached(referenceCode: string): string {
  return `உங்கள் கூடுதல் தகவல் ${referenceCode} எண்ணுடன் சேர்க்கப்பட்டது.`;
}

// --- Phase 4: status messages -------------------------------------------
// Citizen-facing Tamil status words. Kept HERE (not reused from reference.ts's
// STATUS_META, which is staff-only) so the tone sent to a citizen stays under
// this file's control. Fixed strings — no LLM text ever reaches a citizen.
const CITIZEN_STATUS_TA: Record<string, string> = {
  received: "பெறப்பட்டது",
  in_progress: "நடவடிக்கை எடுக்கப்படுகிறது",
  resolved: "தீர்க்கப்பட்டது",
  closed_no_action: "மூடப்பட்டது — நடவடிக்கை இயலாது",
};

// Tamil for the fixed close reasons (keys mirror reference.ts CLOSE_REASONS).
// Included in the closed-status message so the citizen learns why.
const CITIZEN_CLOSE_REASON_TA: Record<string, string> = {
  not_our_jurisdiction: "இது இந்த அலுவலகத்தின் அதிகார எல்லைக்கு உட்படாதது",
  duplicate_external: "வேறு வழியில் ஏற்கனவே கையாளப்பட்டது",
  insufficient_info: "நடவடிக்கை எடுக்க போதிய தகவல் இல்லை",
  resolved_by_dept: "சம்பந்தப்பட்ட துறையால் தீர்க்கப்பட்டது",
  not_a_grievance: "இது ஒரு குடிமை புகார் அல்ல",
};

function statusTa(status: string): string {
  return CITIZEN_STATUS_TA[status] ?? status;
}

function fmtDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`;
}

// Auto-update fired when staff move the Issue's status. ID + new status only.
// For closed_no_action, the fixed-list reason is appended.
export function statusUpdate(
  referenceCode: string,
  status: string,
  closeReason?: string | null,
): string {
  const lines = [
    `உங்கள் புகார் ${referenceCode}`,
    `புதிய நிலை: ${statusTa(status)}`,
  ];
  if (status === "closed_no_action" && closeReason && CITIZEN_CLOSE_REASON_TA[closeReason]) {
    lines.push(`காரணம்: ${CITIZEN_CLOSE_REASON_TA[closeReason]}`);
  }
  return lines.join("\n");
}

// Reply to a citizen who sent their ID back to check status. Current status +
// the date it last changed. Never echoes the grievance content.
export function statusResult(referenceCode: string, status: string, lastChanged: Date): string {
  return [
    `புகார் ${referenceCode}`,
    `நிலை: ${statusTa(status)}`,
    `கடைசி புதுப்பிப்பு: ${fmtDate(lastChanged)}`,
  ].join("\n");
}

// The inbound ID matched the pattern but no such ticket exists.
export function statusNotFound(referenceCode: string): string {
  return `${referenceCode} எனும் எண் கண்டறியப்படவில்லை. உங்கள் எண்ணை சரிபார்த்து மீண்டும் அனுப்பவும்.`;
}

// --- Phase 5: safety messages -------------------------------------------

// Sent to any number NOT on the demo allowlist. States plainly that this is a
// demonstration number that is not monitored, and points real grievances to the
// CM Helpline (1100). No ticket is created for them.
export function demoNotice(): string {
  return [
    "இது ஒரு செயல்விளக்க (demo) எண் மட்டுமே — இது கண்காணிக்கப்படுவதில்லை.",
    "உண்மையான புகார்களுக்கு முதல்வர் உதவி எண் 1100-ஐ தொடர்பு கொள்ளவும்.",
  ].join("\n");
}

// Life-safety language detected. Points to emergency services and makes clear
// this number cannot help with an emergency. Never "the office will handle it".
export function emergencyNotice(): string {
  return [
    "இது அவசர உதவிக்கான எண் அல்ல.",
    "உயிருக்கு ஆபத்து எனில் உடனடியாக அழைக்கவும்:",
    "ஆம்புலன்ஸ் 108 · காவல் 100 · தீயணைப்பு 101 · அனைத்திற்கும் 112",
  ].join("\n");
}

// Greeting / thanks / spam — one gentle Tamil nudge on how to actually file or
// check a complaint. Sent once, then the number stays quiet for an hour. The
// status-check line says FORWARD the confirmation message, never "type your
// TN-#### number" — same forward-not-type rule as confirmation() (a voice-first
// user doesn't type the code back; see the status-check-forward finding).
export function nonGrievanceReply(): string {
  return [
    `வணக்கம்! இது ${officeName()} புகார் பதிவு சேவை எண்.`,
    "தண்ணீர், மின்சாரம், சாலை, சாக்கடை போன்ற பொதுச் சிக்கல்களை இங்கே பதிவு செய்யலாம்.",
    "புகார் அளிக்க, உங்கள் பிரச்சினையை தமிழில் குரல் பதிவாகவோ எழுத்தாகவோ அனுப்பவும்.",
    "ஏற்கனவே புகார் அளித்திருந்தால், நிலையை அறிய அந்த உறுதிப்படுத்தல் செய்தியை எங்களுக்கு Forward செய்யுங்கள்.",
  ].join("\n");
}

// --- Phase 7: staff canned replies --------------------------------------
// One-tap fixed messages staff can send back to a citizen from the dashboard.
// Each references the ticket ID so the citizen knows which complaint it's about.
// They deliberately never promise a fix or a date — fixed office language only.
export type CannedReplyKey =
  | "reply_need_location"
  | "reply_forwarded_dept"
  | "reply_acknowledged";

// English glosses for the staff-facing buttons (never sent). Kept next to the
// bodies so a new canned reply is one edit. Order = button order.
export const CANNED_REPLIES: ReadonlyArray<{ key: CannedReplyKey; label: string }> = [
  { key: "reply_acknowledged", label: "Acknowledge" },
  { key: "reply_need_location", label: "Ask for location" },
  { key: "reply_forwarded_dept", label: "Forwarded to dept." },
];

const CANNED_BODY: Record<CannedReplyKey, (referenceCode: string) => string> = {
  // "We've received your request and are looking into it." (no promise of a fix)
  reply_acknowledged: (ref) =>
    [`உங்கள் புகார் ${ref}`, `இது பெறப்பட்டது; நாங்கள் பரிசீலித்து வருகிறோம்.`].join("\n"),
  // "Please send a voice note with the exact location." (unblocks a vague report)
  reply_need_location: (ref) =>
    [
      `உங்கள் புகார் ${ref}`,
      `சரியான இடத்தை தெரிவிக்க, தயவுசெய்து ஒரு குரல் பதிவு அனுப்பவும்.`,
    ].join("\n"),
  // "Your request has been forwarded to the concerned department."
  reply_forwarded_dept: (ref) =>
    [`உங்கள் புகார் ${ref}`, `சம்பந்தப்பட்ட துறைக்கு அனுப்பப்பட்டது.`].join("\n"),
};

export function isCannedReplyKey(key: string): key is CannedReplyKey {
  return key in CANNED_BODY;
}

export function cannedReply(key: CannedReplyKey, referenceCode: string): string {
  return CANNED_BODY[key](referenceCode);
}

// --- Locality-on-Tap fallback -------------------------------------------
// Asked right after the receipt when we couldn't recognise the village from the
// message. Keeps the register-first flow: the ticket already exists; this only
// enriches its locality. "பகுதி" = locality (the MLA-deployment term).
export function localityAsk(): string {
  return [
    "இந்தப் பிரச்சினை எந்தப் பகுதியில்?",
    "உங்கள் ஊர்/பகுதியின் பெயரைத் தமிழில் அனுப்பவும்.",
  ].join("\n");
}

// Locality-first ticketing: asked to a BRAND-NEW citizen whose grievance we
// can't locate yet, BEFORE any ticket/TN exists. Acknowledges receipt (so they
// know it landed) but deliberately gives no number yet — the TN is minted once
// they answer. Invites a VOICE reply (matches the voice-first persona) or text.
export function localityAskFirst(): string {
  return [
    "உங்கள் புகாரைப் பெற்றோம்.",
    "இது எந்தப் பகுதியில்? உங்கள் ஊர்/பகுதியின் பெயரைச் சொல்லியோ (voice) எழுதியோ அனுப்பவும்.",
  ].join("\n");
}

// Body shown above the FIRST-contact locality tap-list (smooth-onboarding B).
// Frames the list as "tap OR say your village" — taps are optional, voice stays
// primary for the voice-first user. When it's a brand-new citizen the greeting is
// folded in here so they get ONE bubble, not greeting + ask stacked.
export function localityFirstListBody(firstContact: boolean): string {
  const lead = firstContact
    ? "வணக்கம்! உங்கள் புகாரைப் பெற்றோம்."
    : "உங்கள் புகாரைப் பெற்றோம்.";
  return [
    lead,
    "இது எந்தப் பகுதியில்? கீழே உள்ள பட்டியலில் தேர்ந்தெடுக்கவும், அல்லது உங்கள் ஊர்/பகுதியின் பெயரைச் சொல்லியோ (voice) எழுதியோ அனுப்பவும்.",
  ].join("\n");
}

// The escape row on that list: "my area isn't here" — a tap sends them the open
// voice/text ask instead of a wrong village. Kept short (WhatsApp caps rows at 24).
export function localityOtherRowTitle(): string {
  return "என் ஊர் இங்கே இல்லை";
}

// Re-ask body when a citizen's spoken/typed area didn't match — we DON'T give up
// after one miss (a bare village name is the hardest thing for voice ASR; see the
// live finding). We re-offer the SAME tap-list with this apology so they can tap
// their area instead of fighting ASR, or say it again. After a few misses intake
// hands the row to staff (localityNotFound) so they're not looped forever.
export function localityRetry(): string {
  return [
    "மன்னிக்கவும், அந்தப் பகுதியைக் கண்டறிய முடியவில்லை.",
    "கீழே உள்ள பட்டியலில் தேர்ந்தெடுக்கவும், அல்லது உங்கள் ஊர்/பகுதியின் பெயரை மீண்டும் சொல்லியோ (voice) எழுதியோ அனுப்பவும்.",
  ].join("\n");
}

// Body shown above the tap-list when the typed name matched several villages.
export function localityChoose(): string {
  return "கீழே உள்ள பட்டியலில் உங்கள் பகுதியைத் தேர்ந்தெடுக்கவும்:";
}

// Locality recorded on the ticket — the CLOSING message. Names the locality back,
// then restates the ticket number + the "forward to check status" instruction, so
// this last bubble is the one the citizen forwards later (parseReferenceCode reads
// the code out of it).
export function localitySaved(localityTa: string, referenceCode: string): string {
  return [
    `உங்கள் பகுதி பதிவு செய்யப்பட்டது: ${localityTa}.`,
    `உங்கள் எண்: ${referenceCode}`,
    `நிலையை அறிய, இந்தச் செய்தியை எங்களுக்கு Forward செய்யுங்கள்.`,
  ].join("\n");
}

// Typed name matched nothing; staff will set the locality by hand.
export function localityNotFound(): string {
  return "மன்னிக்கவும், அந்தப் பகுதியைக் கண்டறிய முடியவில்லை. எங்கள் அலுவலகம் அதைச் சேர்க்கும்.";
}
