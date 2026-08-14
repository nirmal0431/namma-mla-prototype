// Auto-categorisation into the 8 frozen categories + urgency.
//
// This is the OFFLINE default: a deterministic Tamil/Tanglish keyword matcher.
// CONTEXT.md calls for "a cheap fast model, not a frontier one" for this — the
// LLM version drops in behind the same signature later. Keeping a keyword
// fallback is worthwhile anyway: it is free, instant, and a safety net when the
// model is down. Both category and urgency are staff-overridable in one tap, so
// wrong guesses are cheap. "Other" at 15-25% is expected, not a failure.

import type { CategoryKey, Urgency } from "@/lib/reference";

export interface Categorization {
  category: CategoryKey;
  urgency: Urgency;
}

// Ordered most-specific first. Each category lists Tamil stems + Tanglish/English
// hints. Matching is substring, lowercased, so it tolerates ASR spelling drift.
const CATEGORY_KEYWORDS: Array<{ key: CategoryKey; words: string[] }> = [
  { key: "water", words: ["தண்ணீர்", "குடிநீர்", "குழாய்", "டேங்க்", "water", "thanni"] },
  { key: "electricity", words: ["மின்சார", "மின்கம்ப", "தெரு விளக்கு", "விளக்கு", "current", "eb", "power"] },
  { key: "drainage", words: ["சாக்கடை", "கழிவுநீர்", "வடிகால்", "குப்பை", "நாத்தம்", "drainage", "sewage", "garbage"] },
  { key: "roads", words: ["ரோட்டு", "ரோடு", "சாலை", "பள்ளம்", "தார்", "road", "pothole"] },
  { key: "ration", words: ["ரேஷன்", "அரிசி", "ஸ்மார்ட் கார்டு", "கார்டு", "pds", "ration"] },
  { key: "pension", words: ["ஓய்வூதிய", "பென்ஷன்", "விதவை", "முதியோர்", "நலன்", "pension", "welfare"] },
  { key: "certificates", words: ["பட்டா", "சான்றிதழ்", "வருமான", "patta", "certificate"] },
];

// Words that signal urgency (not emergency — that is Phase 5 routing). Danger,
// "immediately", accident-prone. Bumps urgency to urgent; staff can override.
// "ஆபத்" (not "ஆபத்து") so the inflected adjective "ஆபத்தான" ("dangerous …")
// matches too, not just the noun "ஆபத்து".
const URGENT_HINTS = ["ஆபத்", "உடனடி", "விபத்து", "சாஞ்சு", "danger", "urgent", "accident"];

export function categorize(text: string | null | undefined): Categorization {
  const hay = (text ?? "").toLowerCase();

  let category: CategoryKey = "other";
  for (const { key, words } of CATEGORY_KEYWORDS) {
    if (words.some((w) => hay.includes(w.toLowerCase()))) {
      category = key;
      break;
    }
  }

  const urgency: Urgency = URGENT_HINTS.some((w) => hay.includes(w.toLowerCase()))
    ? "urgent"
    : "normal";

  return { category, urgency };
}
