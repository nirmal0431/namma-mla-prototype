// Phase 5 inbound safety classification.
//
// Before a message becomes a grievance ticket it passes two safety checks:
//
//  1. EMERGENCY — medical / violence / threat-to-life language. A grievance bot
//     must never be the only thing between someone and help (CONTEXT.md), so we
//     point them at emergency services and create NO ticket. This is MVP, not v2.
//
//  2. NON-GRIEVANCE — a bare greeting, a thank-you, or obvious spam/abuse. We
//     reply once in Tamil and create no ticket (then stay quiet for an hour).
//
// Both are deliberately CONSERVATIVE keyword matchers: a false "non-grievance"
// would drop a real complaint, so anything not clearly a greeting/thanks/spam is
// treated as a grievance and goes through. The categoriser's "other" bucket is
// the safety net for genuine-but-odd grievances. The LLM classifier can sharpen
// this later behind the same `classifyInbound` signature.

export type InboundClass = "emergency" | "non_grievance" | "grievance";

// Life-safety language. Kept broad on purpose — but note a false positive here
// sends the emergency reply and creates NO ticket, so an over-broad word can
// DROP a real grievance. So the keyword list stays to UNAMBIGUOUS life/medical
// terms; context-dependent danger words (ஆபத்து/விபத்து/அவசர) are deliberately
// left out because they appear in ordinary infrastructure grievances too
// ("இந்த சாலை ஆபத்தானது" = dangerous road, "விபத்து நடக்குது" = accidents happen
// here) — disambiguating those needs the message meaning, which is the job of
// the planned LLM emergency layer (OR-combined with these keywords), NOT a
// substring match. Stems are kept SHORT so Tamil case-inflections still match:
// "உயிர" catches உயிர்/உயிருக்கு/உயிரை/உயிரோட (the F4 miss); "காப்பாத்" catches
// காப்பாத்து/காப்பாத்துங்க.
const EMERGENCY_HINTS = [
  // Tamil — life / medical, unambiguous
  "உயிர", "ரத்தம்", "மயக்கம்", "மயங்க", "மூச்சு", "மூழ்க", "தற்கொலை",
  "செத்து", "சாகப்போ", "கொலை", "அடிக்கிற", "அடிதடி", "தீ விபத்து", "தீப்பிடி",
  "எரியுது", "ஆம்புலன்ஸ்", "மருத்துவமனை", "காப்பாத்", "அபாயம்",
  // Tanglish / English
  "emergency", "ambulance", "bleeding", "unconscious", "heart attack",
  "suicide", "dying", "attacked", "assault", "fire accident", "help me",
  "108", "112",
];

// Bare greetings / thanks — a message that is ONLY this (no grievance content)
// is non-grievance. Matched as whole-message after trimming, not substring, so
// "வணக்கம், தண்ணீர் வரலை" (greeting + grievance) still counts as a grievance.
const GREETING_ONLY = [
  "வணக்கம்", "ஹலோ", "நன்றி", "ரொம்ப நன்றி", "தேங்க்ஸ்", "ஓகே", "சரி",
  "hi", "hii", "hello", "hey", "thanks", "thank you", "ok", "okay", "vanakkam",
];

// Obvious spam/abuse tokens. Short list; abuse detection is not the point of the
// prototype, we just need to not open a ticket for it.
const SPAM_ABUSE_HINTS = [
  "loan", "offer", "lottery", "winner", "http://", "https://", "www.",
  "பணம் வெல்லுங்க", "லோன்",
];

function normalize(text: string | null | undefined): string {
  return (text ?? "").trim().toLowerCase();
}

export function isEmergency(text: string | null | undefined): boolean {
  const hay = normalize(text);
  if (!hay) return false;
  return EMERGENCY_HINTS.some((w) => hay.includes(w.toLowerCase()));
}

export function classifyInbound(text: string | null | undefined): InboundClass {
  const hay = normalize(text);
  if (isEmergency(hay)) return "emergency";

  // Spam/abuse anywhere in the message.
  if (SPAM_ABUSE_HINTS.some((w) => hay.includes(w.toLowerCase()))) {
    return "non_grievance";
  }

  // Greeting/thanks ONLY (the whole message is a greeting token, allowing a
  // trailing punctuation mark). A greeting followed by a grievance is not caught
  // here and correctly falls through to "grievance".
  const stripped = hay.replace(/[.!?,\s]+$/g, "");
  if (GREETING_ONLY.includes(stripped)) return "non_grievance";

  return "grievance";
}
