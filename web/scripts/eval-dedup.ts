// Synthetic replay harness for SEMANTIC DEDUP (docs/ideas/semantic-sense-making.md).
//
// The question: does the live exact-match dedup KEY (category + ward/locality)
// keep apart grievances that are really the SAME problem? Prod doesn't yet have
// enough real volume to answer (see scripts/audit-dedup.ts), so this replays a
// hand-built set of ground-truth clusters — each cluster is ONE real problem in
// ONE locality, worded several ways (Tamil / Tanglish / English), some phrasings
// deliberately landing in the keyword matcher's blind spots.
//
// It runs each message through the REAL categorisers (keyword categorize() and
// LLM categorizeSmart()), forms the exact-match key the same way dedup.ts does
// (category + locality — locality is fixed per cluster here, so fragmentation is
// driven purely by category disagreement), and reports how many true clusters
// SPLIT into more than one key under each path. A split = a real duplicate the
// current dedup would file as a separate issue.
//
// This is the direct test of the one-pager's core assumption. It never touches
// the database. The LLM column is meaningless without a real GEMINI_API_KEY.
//
// Run:  npm run eval:dedup   (INTAKE_LLM is forced on below)

import "./env";
process.env.INTAKE_LLM = "1"; // force the LLM path on regardless of shell env

import { categorize } from "@/lib/categorize";
import { categorizeSmart } from "@/lib/categorize-llm";
import { geminiApiKey } from "@/lib/config";

interface Cluster {
  id: string;
  locality: string; // fixed for every variant — mirrors a known ward/village
  note: string; // the real-world problem, for the human reading the output
  variants: string[]; // the SAME problem, different wording / language
}

// Five real problems, each reported the way five different citizens actually
// would — including English/Tanglish phrasings with no keyword stem, which the
// cheap path drops into "other" and thereby fragments the cluster.
const CLUSTERS: Cluster[] = [
  {
    id: "W1",
    locality: "Uthiramerur",
    note: "No drinking water for days on one street",
    variants: [
      "குடிநீர் மூணு நாளா வரலை",
      "thanni varave illa 3 days aachu",
      "en area la kudineer sludge maadhiri varuthu",
      "no drinking water on our street since Monday",
    ],
  },
  {
    id: "E1",
    locality: "Walajabad",
    note: "Streetlight / power out in a lane",
    variants: [
      "தெருவிளக்கு எரியலை எங்க தெருவுல",
      "current pona rendu mani neram aachu",
      "streetlight is off in our lane",
      "transformer near the school keeps sparking",
    ],
  },
  {
    id: "D1",
    locality: "Iyyampetti",
    note: "Drainage overflowing on the street",
    variants: [
      "சாக்கடை நிரம்பி வழியுது",
      "chaakkadai block aayiduchu romba naala",
      "sewage overflowing onto the street",
    ],
  },
  {
    id: "R1",
    locality: "Uthiramerur",
    note: "Dangerous pothole near the bus stop",
    variants: [
      "ரோட்டுல ஆபத்தான பள்ளம் இருக்கு",
      "road la gundu maadhiri periya pallam",
      "big pothole near the bus stop, someone will fall",
    ],
  },
  {
    id: "P1",
    locality: "Walajabad",
    note: "Widow pension stopped",
    variants: [
      "விதவை ஓய்வூதியம் நிறுத்திட்டாங்க",
      "widow pension stopped for 3 months",
    ],
  },
];

type Keyed = { text: string; kwKey: string; llmKey: string; kwCat: string; llmCat: string; source: string };

async function main() {
  const hasKey = Boolean(geminiApiKey());
  if (!hasKey) {
    console.warn(
      "\n⚠  No GEMINI_API_KEY in .env.local — the LLM column just mirrors the keyword\n" +
        "   fallback, so its numbers are meaningless. Add the key and re-run.\n",
    );
  }

  let kwSplits = 0;
  let llmSplits = 0;
  let kwMissedPairs = 0;
  let llmMissedPairs = 0;
  let totalPairs = 0;

  console.log("\n=== SEMANTIC DEDUP REPLAY — each cluster is ONE real problem ===");

  for (const c of CLUSTERS) {
    const rows: Keyed[] = [];
    for (const text of c.variants) {
      const kw = categorize(text);
      const llm = await categorizeSmart(text);
      rows.push({
        text,
        kwCat: kw.category,
        llmCat: llm.category,
        kwKey: `${kw.category}|${c.locality}`,
        llmKey: `${llm.category}|${c.locality}`,
        source: llm.source,
      });
    }

    const kwKeys = new Set(rows.map((r) => r.kwKey));
    const llmKeys = new Set(rows.map((r) => r.llmKey));
    const kwSplit = kwKeys.size > 1;
    const llmSplit = llmKeys.size > 1;
    if (kwSplit) kwSplits++;
    if (llmSplit) llmSplits++;

    // Pairwise: how many "same real problem" pairs would NOT be merged.
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length; j++) {
        totalPairs++;
        if (rows[i].kwKey !== rows[j].kwKey) kwMissedPairs++;
        if (rows[i].llmKey !== rows[j].llmKey) llmMissedPairs++;
      }
    }

    console.log(
      `\n  [${c.id}] ${c.note}  (locality: ${c.locality})\n` +
        `    keyword: ${kwSplit ? `✗ SPLIT into ${kwKeys.size} keys` : "✓ 1 key"}` +
        `    llm: ${llmSplit ? `✗ SPLIT into ${llmKeys.size} keys` : "✓ 1 key"}`,
    );
    for (const r of rows) {
      console.log(
        `      "${truncate(r.text, 48)}"\n` +
          `         kw → ${pad(r.kwCat)}  llm → ${pad(r.llmCat)} [${r.source}]`,
      );
    }
  }

  console.log("\n=== SIGNAL (lower is better — a split/missed pair is a real dupe filed separately) ===");
  console.log(`  clusters that FRAGMENTED:   keyword ${kwSplits}/${CLUSTERS.length}   llm ${llmSplits}/${CLUSTERS.length}`);
  console.log(`  same-problem pairs MISSED:  keyword ${kwMissedPairs}/${totalPairs}   llm ${llmMissedPairs}/${totalPairs}`);
  console.log(
    `\n  Read it this way:\n` +
      `   · keyword fragments a lot + llm ~0  → semantic dedup (via the LLM category) earns its place.\n` +
      `   · both ~0                            → exact-match already holds; ship priority-rank, defer dedup.\n` +
      `   · llm still fragments                → category alone isn't enough; you'd need embeddings, not just A1.\n` +
      (hasKey ? "\n" : "  (no GEMINI_API_KEY — llm numbers above are meaningless)\n"),
  );
  process.exit(0);
}

const pad = (s: string) => s.padEnd(12);
const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
