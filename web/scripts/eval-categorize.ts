// Accuracy harness for semantic intake (A1) — the gate that decides whether the
// LLM categoriser is worth the call.
//
// Runs BOTH the deterministic keyword categorise() and the LLM categorizeSmart()
// over a hand-labelled gold set of real-shaped Tamil / Tanglish / English
// grievances, and reports how often each agrees with the human label — overall
// and on the two places the keyword matcher is known to be blind:
//   1. the "other" bucket (English/Tanglish with no keyword hit), and
//   2. inflected / implied urgency (accident-prone, danger, without the exact stem).
//
// Decision rule (docs/ideas/give-the-bot-a-brain.md): ship A1 only if the LLM
// clearly beats keywords on those two — otherwise it's not worth the token.
//
// Run:  INTAKE_LLM is forced on here; you only need a real GEMINI_API_KEY in
//       .env.local.  ->  npm run eval:categorize
//
// This is a read-only eval: it never touches the database.

import "./env";
process.env.INTAKE_LLM = "1"; // force the LLM path on regardless of shell env

import { categorize } from "@/lib/categorize";
import { categorizeSmart } from "@/lib/categorize-llm";
import { geminiApiKey } from "@/lib/config";
import type { CategoryKey, Urgency } from "@/lib/reference";

interface GoldItem {
  text: string;
  category: CategoryKey;
  urgency: Urgency;
  // Tags the weakness this item probes, so we can score the hard subsets.
  tags?: Array<"keyword-blind-category" | "keyword-blind-urgency">;
}

// Hand-labelled. Deliberately weighted toward the keyword matcher's blind spots
// (English/Tanglish with no stem, implied danger) — a fair test targets the
// cases the cheap path already handles AND the ones it can't.
const GOLD: GoldItem[] = [
  // Cases the keyword matcher already handles (regression floor) --------------
  { text: "குடிநீர் மூணு நாளா வரலை", category: "water", urgency: "normal" },
  { text: "thanni 3 naala varala romba kastam", category: "water", urgency: "normal" },
  { text: "current pona rendu mani neram aachu", category: "electricity", urgency: "normal" },
  { text: "சாக்கடை நிரம்பி வழியுது", category: "drainage", urgency: "normal" },
  { text: "garbage not collected for a week", category: "drainage", urgency: "normal" },
  { text: "ரேஷன் கார்டு வேலை செய்யலை", category: "ration", urgency: "normal" },
  { text: "விதவை ஓய்வூதியம் நிறுத்திட்டாங்க", category: "pension", urgency: "normal" },
  { text: "வருமான சான்றிதழ் வேணும்", category: "certificates", urgency: "normal" },
  { text: "ரோட்டுல ஆபத்தான பள்ளம், விபத்து ஆகும்", category: "roads", urgency: "urgent" },

  // Keyword-BLIND category: English/Tanglish, no stem in the keyword table -----
  { text: "streetlight is off in our lane", category: "electricity", urgency: "normal", tags: ["keyword-blind-category"] },
  { text: "transformer near the school is sparking", category: "electricity", urgency: "urgent", tags: ["keyword-blind-category", "keyword-blind-urgency"] },
  { text: "sewage overflowing onto the street", category: "drainage", urgency: "normal", tags: ["keyword-blind-category"] },
  { text: "en area la kudineer sludge maadhiri varuthu", category: "water", urgency: "normal", tags: ["keyword-blind-category"] },
  { text: "widow pension application pending 3 months", category: "pension", urgency: "normal", tags: ["keyword-blind-category"] },

  // Keyword-BLIND urgency: danger implied without the exact urgent stem --------
  { text: "live wire hanging low over the footpath, kids play there", category: "electricity", urgency: "urgent", tags: ["keyword-blind-category", "keyword-blind-urgency"] },
  { text: "manhole open on main road at night, no cover", category: "drainage", urgency: "urgent", tags: ["keyword-blind-urgency"] },

  // Genuinely other (both should say other) -----------------------------------
  { text: "when is the next grievance camp in our area?", category: "other", urgency: "normal" },
];

type Row = { label: GoldItem; kw: { category: string; urgency: string }; llm: { category: string; urgency: string; source: string } };

async function main() {
  const hasKey = Boolean(geminiApiKey());
  if (!hasKey) {
    console.warn(
      "\n⚠  No GEMINI_API_KEY in .env.local — the LLM column will just mirror the keyword\n" +
        "   fallback, so this run measures nothing. Add the key and re-run.\n",
    );
  }

  const rows: Row[] = [];
  for (const item of GOLD) {
    const kw = categorize(item.text);
    const llm = await categorizeSmart(item.text);
    rows.push({
      label: item,
      kw: { category: kw.category, urgency: kw.urgency },
      llm: { category: llm.category, urgency: llm.urgency, source: llm.source },
    });
  }

  // Per-item table (only the interesting columns).
  console.log("\n=== per-item (gold → keyword | llm) ===");
  for (const r of rows) {
    const catKw = mark(r.kw.category === r.label.category, r.kw.category);
    const catLlm = mark(r.llm.category === r.label.category, r.llm.category);
    const urgKw = mark(r.kw.urgency === r.label.urgency, r.kw.urgency);
    const urgLlm = mark(r.llm.urgency === r.label.urgency, r.llm.urgency);
    console.log(
      `\n  "${truncate(r.label.text, 56)}"\n` +
        `    gold: ${r.label.category}/${r.label.urgency}\n` +
        `    kw  : ${catKw} / ${urgKw}\n` +
        `    llm : ${catLlm} / ${urgLlm}  [${r.llm.source}]`,
    );
  }

  // Aggregate scoreboard.
  const all = rows;
  const blindCat = rows.filter((r) => r.label.tags?.includes("keyword-blind-category"));
  const blindUrg = rows.filter((r) => r.label.tags?.includes("keyword-blind-urgency"));

  console.log("\n=== agreement with gold label (higher is better) ===");
  scoreLine("category — ALL", all, "category");
  scoreLine("category — keyword-blind subset", blindCat, "category");
  scoreLine("urgency  — ALL", all, "urgency");
  scoreLine("urgency  — keyword-blind subset", blindUrg, "urgency");

  console.log(
    "\nDecision: ship A1 only if the LLM clearly wins the keyword-blind subsets.\n" +
      (hasKey ? "" : "(no key set — numbers above are meaningless until you add GEMINI_API_KEY)\n"),
  );
  process.exit(0);
}

function scoreLine(name: string, rows: Row[], field: "category" | "urgency") {
  if (rows.length === 0) return;
  const kw = rows.filter((r) => r.kw[field] === r.label[field]).length;
  const llm = rows.filter((r) => r.llm[field] === r.label[field]).length;
  const n = rows.length;
  console.log(
    `  ${name.padEnd(34)}  keyword ${kw}/${n} (${pct(kw, n)})   llm ${llm}/${n} (${pct(llm, n)})`,
  );
}

const mark = (ok: boolean, v: string) => (ok ? `✓ ${v}` : `✗ ${v}`);
const pct = (a: number, b: number) => `${Math.round((a / b) * 100)}%`;
const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
