// Locality auto-detection from a citizen's message / ASR transcript.
//
// The mechanic (see docs/ideas/locality-on-tap.md): a real constituency has
// ~130 localities, far past WhatsApp's 10-row list cap, and citizens name their
// village in the message itself ("Kolivakkam-la thanni prachanai"). So instead
// of a tap-menu, we RECOGNISE the village they already said. This module matches
// the inbound text against the constituency gazetteer (English + Tamil + spelling
// variants) and returns the locality, or null when none is confidently found.
//
// Like categorize.ts this is the OFFLINE default: a deterministic matcher, free
// and instant, that an LLM sharpens later behind the same signature. A wrong or
// missing match is cheap — locality is best-effort enrichment, never blocking,
// and staff can set it in one tap. When nothing matches we return null and the
// ticket stays locality-less exactly as before (the type-to-filter fallback and
// staff assignment cover the rest).

import gazetteer from "@/data/uthiramerur-localities.json";

export interface Locality {
  id: string;
  en: string;
  ta: string;
  zone: string;
  boothCount: number;
  aliases: string[];
}

export interface LocalityMatch {
  id: string;
  en: string;
  ta: string;
  score: number; // 0..1 confidence
  method: "ta" | "romanized" | "fuzzy";
  matched: string; // the key text that matched, for logging/debugging
}

export const LOCALITIES: Locality[] = (gazetteer.localities as Locality[]).map((l) => ({
  id: l.id,
  en: l.en,
  ta: l.ta,
  zone: l.zone,
  boothCount: l.boothCount,
  aliases: l.aliases ?? [],
}));

export const LOCALITY_TERM = gazetteer.localityTerm as { en: string; ta: string };

const LOCALITY_BY_ID = new Map(LOCALITIES.map((l) => [l.id, l]));

// Below this we treat the message as naming no locality (staff/fallback handle it).
const MATCH_THRESHOLD = 0.8;

// Lowercase, drop punctuation, collapse whitespace — for romanized (English /
// Tanglish) comparison. Tamil script is left untouched (handled separately).
function romanize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9஀-௿\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Simplistic edit-distance ratio (Levenshtein-based), enough to catch ASR
// spelling drift like "kolivaakam" -> "kolivakkam" without a dependency.
function ratio(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return 0;
  const dp = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  const dist = dp[n];
  return 1 - dist / Math.max(m, n);
}

// Tamil place names take case suffixes when spoken ("கோலிவாக்கம்" -> in
// "கோலிவாக்கத்துல"), so the full name is rarely a clean substring. Dropping the
// trailing consonant+pulli / short vowel (2 code units) gives a stem that IS a
// prefix of the inflected form. Tamil is all in the BMP, so slice() is code-unit
// safe here.
function tamilStem(ta: string): string {
  return ta.replace(/\s+/g, "").slice(0, -2);
}

interface Candidate {
  loc: Locality;
  score: number;
  method: LocalityMatch["method"];
  matched: string;
  keyLen: number;
}

// Detect which locality (if any) a message names. Returns the highest-confidence
// match at or above threshold, else null. Ties break toward the longer matched
// key (the more specific village name).
export function matchLocality(text: string | null | undefined): LocalityMatch | null {
  if (!text || !text.trim()) return null;
  const rom = romanize(text);
  const romTokens = new Set(rom.split(" ").filter((t) => t.length >= 3));
  const romTokenList = [...romTokens];

  let best: Candidate | null = null;
  const consider = (c: Candidate) => {
    if (
      !best ||
      c.score > best.score ||
      (c.score === best.score && c.keyLen > best.keyLen)
    ) {
      best = c;
    }
  };

  for (const loc of LOCALITIES) {
    // --- Tamil script ---
    if (loc.ta) {
      const taKey = loc.ta.replace(/\s+/g, "");
      if (text.replace(/\s+/g, "").includes(taKey)) {
        consider({ loc, score: 0.98, method: "ta", matched: loc.ta, keyLen: taKey.length });
      } else {
        const stem = tamilStem(loc.ta);
        if (stem.length >= 4 && text.includes(stem)) {
          consider({ loc, score: 0.9, method: "ta", matched: stem, keyLen: stem.length });
        }
      }
    }

    // --- Romanized: English name + spelling-variant aliases ---
    const romKeys = [loc.en, ...loc.aliases].map(romanize).filter(Boolean);
    for (const rk of romKeys) {
      if (rk.includes(" ")) {
        // Multi-word village: full phrase is strongest; else its lead word.
        if (rom.includes(rk)) {
          consider({ loc, score: 0.95, method: "romanized", matched: rk, keyLen: rk.length });
        } else {
          const first = rk.split(" ")[0];
          if (first.length >= 4 && romTokens.has(first)) {
            consider({ loc, score: 0.85, method: "romanized", matched: first, keyLen: first.length });
          }
        }
      } else if (romTokens.has(rk)) {
        consider({ loc, score: 0.95, method: "romanized", matched: rk, keyLen: rk.length });
      } else if (rk.length >= 6 && rom.includes(rk)) {
        // long name embedded without a clean token boundary
        consider({ loc, score: 0.88, method: "romanized", matched: rk, keyLen: rk.length });
      }
    }

    // --- Fuzzy (ASR spelling drift) — only clears threshold on a strong ratio,
    //     and always scores below an exact hit so exacts win. ---
    for (const rk of romKeys) {
      const key = rk.replace(/\s+/g, "");
      if (key.length < 5) continue;
      for (const tok of romTokenList) {
        if (Math.abs(tok.length - key.length) > 2) continue;
        const r = ratio(tok, key);
        if (r >= 0.86) {
          consider({ loc, score: 0.8 + (r - 0.86) * 0.5, method: "fuzzy", matched: rk, keyLen: key.length });
        }
      }
    }
  }

  if (!best) return null;
  const b = best as Candidate;
  if (b.score < MATCH_THRESHOLD) return null;
  return { id: b.loc.id, en: b.loc.en, ta: b.loc.ta, score: Math.min(1, b.score), method: b.method, matched: b.matched };
}

// Sentinel row id for the first-contact locality tap-list: "my area isn't here".
// Not a gazetteer id — localityById() returns undefined for it, and intake reads
// it as "send the open voice/text ask instead of minting a wrong village".
export const LOCALITY_OTHER = "__other__";

// The most likely localities to offer as taps on the first ask (smooth-onboarding
// B), ranked by booth count (population proxy) so the biggest villages surface
// first. A tap is optional — the citizen can always just speak their village.
export function topLocalities(limit = 9): Locality[] {
  return LOCALITIES.slice()
    .sort((a, b) => b.boothCount - a.boothCount || a.en.localeCompare(b.en))
    .slice(0, limit);
}

// Look up a locality by its gazetteer id (used by the dashboard label resolver).
export function localityById(id: string | null | undefined): Locality | undefined {
  if (!id) return undefined;
  return LOCALITY_BY_ID.get(id);
}

// Type-to-filter fallback: given the first few letters the citizen typed (Tamil
// or romanized), return up to `limit` matching localities to offer as a tap list.
// Prefix match first (what people expect), then a looser contains match, ranked
// by booth count so the biggest/most-likely villages surface first.
export function filterLocalities(query: string, limit = 10): Locality[] {
  const q = query.trim();
  if (!q) return [];
  const qr = romanize(q);
  const scored: Array<{ loc: Locality; rank: number }> = [];
  for (const loc of LOCALITIES) {
    const en = romanize(loc.en);
    const keys = [en, romanize(loc.ta), ...loc.aliases.map(romanize)];
    let rank = -1;
    if (loc.ta.startsWith(q) || keys.some((k) => k.startsWith(qr))) rank = 2;
    else if (loc.ta.includes(q) || keys.some((k) => k.includes(qr))) rank = 1;
    if (rank >= 0) scored.push({ loc, rank });
  }
  scored.sort((a, b) => b.rank - a.rank || b.loc.boothCount - a.loc.boothCount || a.loc.en.localeCompare(b.loc.en));
  return scored.slice(0, limit).map((s) => s.loc);
}
