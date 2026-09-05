# Semantic Sense-Making — AI that understands the whole pile

> **UPDATE (validated by harness) — semantic dedup is DEFERRED; A1 already solves it.**
> The synthetic replay harness (`npm run eval:dedup`, `web/scripts/eval-dedup.ts`)
> ran 5 ground-truth clusters (one real problem each, worded in Tamil / Tanglish /
> English). The keyword matcher fragmented **3 of 5 clusters (9 of 19 same-problem
> pairs missed)** by dumping English/Tanglish phrasings into `other`. The **LLM
> category (A1, already live in prod via `INTAKE_LLM=1`) collapsed all of it to
> 0/5 and 0/19.**
>
> Because the live dedup already keys on `ticket.category`, and that category is
> already the A1/LLM one in prod, **exact-match dedup already merges these** — the
> mis-clustering was a keyword-era problem A1 solved. An embeddings-based semantic
> layer would buy ~nothing on this evidence. **Revised call: ship priority-rank,
> DEFER semantic dedup. The remaining splitting risk is LOCALITY (null-ward
> orphans), not semantic similarity — invest there, not in embeddings.**
> Prod audit (`scripts/audit-dedup.ts`) also showed too little real volume (2 open
> issues) to contradict this. Re-open only if a real pilot shows the LLM category
> itself fragmenting same-problem reports.

## Problem Statement
How might we use AI to make sense of grievances in aggregate — merging
what's truly the same, ranking what truly matters — so a lone staffer
sees the real picture instead of an exact-match approximation?

## Recommended Direction
Extend the "brain" from understanding ONE message (A1, done) to
understanding the RELATIONSHIP between messages (A2, planned but unbuilt).
Two capabilities, one gate (SEMANTIC=1):

1. Semantic dedup — when a new grievance arrives, AI compares it against
   OPEN issues in the same locality and PROPOSES a merge when they're the
   same real problem despite different words/category. Staffer confirms
   with one tap; never auto-merges. Code still owns the count (same
   discipline as the copilot: AI groups, code counts).

2. AI priority rank — a derived priority (severity x cluster size x age x
   named vulnerability) that orders the triage queue, surfaced as the
   COPILOT_PRIORITY line already scoped. Deterministic inputs, AI only
   for the severity/vulnerability read of the text.

This attacks the real bottleneck (the lone staffer's attention), adds zero
citizen-facing risk, and makes the dashboard, Insights, and MLA brief
smarter for free.

## Key Assumptions to Validate
- [ ] Exact-match dedup actually mis-clusters real Tamil grievances — audit real test-number tickets, not seed data.
- [ ] A false merge is rare and recoverable — require staffer confirm + one-tap un-merge before shipping auto-anything.
- [ ] Priority rank beats the current urgent flag in the staffer's eyes — A/B the ordered queue with the office in the interview.

## MVP Scope
> Post-harness: the semantic-dedup half is DEFERRED (A1 already covers it — see
> the banner). What remains worth building now:

IN:  A derived priority score ordering the open queue (the COPILOT_PRIORITY line
     already scoped) — deterministic inputs, AI only for the severity/vulnerability
     read of the text. Env-gated, OFF by default, fallback on any error.
LATER (only if a pilot shows the LLM category fragmenting): AI-proposed,
     staffer-confirmed merge suggestions — and even then, likely a LOCALITY fix
     (null-ward folding), not embeddings.
OUT: Auto-merge, cross-locality merge, recurrence/RAG, anomaly detection,
     any citizen-facing message, embeddings-based semantic dedup.

## Not Doing (and Why)
- Anomaly / trend detection — no baseline on prototype volume; would demo as fake.
- Recurrence / RAG over history — needs months of data you don't have.
- Conversational clarifying follow-up — reopens the settled no-free-text rule + adds multi-turn state.
- Auto-merge without staffer confirm — a false merge hides a real problem; worse than a false split.

## Open Questions
- Does semantic dedup run inline (adds latency + a Gemini call per inbound, hits the 15 req/min cap on bursts) or as a batch pass the staffer reviews?
- Priority score: fully deterministic, or does AI read "severity"? (Keep as much in code as possible.)
- Un-merge affordance — needed before any merge ships.

---

## Appendix — Full AI opportunity map (session context)

Where AI already lives in the stack:
- Voice → text: Gemini ASR (Tamil)
- Intake (A1): Gemini categorize + bilingual summary + facts
- Safety: LLM emergency-recall layer over the keyword floor
- Cluster brief (Copilot): code computes numbers, Gemini only phrases
- Reports one-liner: deliberately deterministic — NO AI

Core discipline to preserve: **AI is a scalpel, not a paintbrush.** Numbers
are computed in code; AI only understands language and phrases results. Any
new AI must respect that line.

Eight AI opportunities considered, clustered into three directions:
- **A · Make sense of the pile** (semantic dedup + priority rank + recurrence) — CHOSEN
- **B · See it coming** (anomaly/trend early warning) — parked: no baseline on prototype volume, demos as fake
- **C · Close the gaps at the door** (one smart clarifying follow-up) — parked: multi-turn state + reopens free-text rule

Deferred within A: recurrence/RAG (needs months of history), anomaly (needs real volume) — both "A, later."

First task is not code — it's auditing real test-number tickets to confirm
mis-clustering exists. If it doesn't, priority-rank alone is the win and
dedup waits.

### Validation done (harness, this session)
- `scripts/audit-dedup.ts` (read-only, prod): only 2 open issues — too little
  real volume to judge; no mis-clustering visible at this size.
- `scripts/eval-dedup.ts` (`npm run eval:dedup`, synthetic, no DB): keyword
  fragments 3/5 clusters (9/19 pairs); **LLM/A1 category = 0/5, 0/19.**
- Verdict: A1 (already live) resolves category-driven fragmentation. Semantic
  dedup deferred; priority-rank is the remaining win; residual splitting risk is
  locality (null-ward), not similarity. Revisit only if a real pilot shows the
  LLM category itself splitting same-problem reports.
