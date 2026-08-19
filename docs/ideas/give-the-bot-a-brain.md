# Namma MLA — Direction A: "Give the Bot a Brain"

_Ideation one-pager · 18 Aug 2026_

## Problem Statement
**How might we** make the bot *understand* a grievance instead of keyword-matching it — so
every ticket is correctly categorized, correctly prioritized, and correctly clustered by
*meaning*, relieving the staffer from re-reading and re-sorting the machine's guesses?

## Context: where the bot is generic today
- "Categorization" is substring keyword matching (`categorize.ts`), not understanding.
- Dedup is `category + ward + 30d` (`dedup.ts`) — a heuristic, not comprehension.
- The only real AI in the stack is Sarvam ASR (voice→text), a bought commodity.
- Every citizen reply is a fixed template — the bot can slot, not understand.

The seams are pre-cut for this upgrade — the code comments already planned it:
- `categorize.ts`: "the LLM version drops in behind the same signature later"
- `dedup.ts`: "The LLM classifier will sharpen the category signal behind the same seam; the fold logic here does not change."

## Recommended Direction
Replace the two core heuristics with semantic understanding **behind the existing seams**,
keeping the deterministic layer as a free, instant fallback.

**A1 — Semantic intake.** One Claude Haiku call per inbound (after we have text: at creation
for typed/photo-caption, post-ASR for voice — the same seam `dedupTicket` already uses). Input:
raw Tamil / Tanglish / transcript. Output: strict JSON — `category` (one of the 8), `urgency`,
a one-line Tamil+English `summary`, and extracted `facts` (what / where / since-when /
severity). Slots in behind `categorize()`'s signature; on error/timeout, falls through to the
keyword `categorize()` that exists today. Nothing downstream needs to know which fired.

**A2 — Semantic dedup.** Add an embedding per grievance and change the dedup *match signal*
from `category + ward + 30d` to `category + ward + 30d + cosine-similarity > threshold`. The
fold mechanics in `dedup.ts` (singleton → parent, recompute, drop orphan) **do not change** —
only the `WHERE` that selects the parent. "No water" and "dirty water" stop merging; "street
light off" and "no light on our road" start merging.

Build **A1 first** (standalone, immediately visible), then **A2** (consumes A1's cleaner
category signal). Directions C (MLA brief) and B (staffer copilot) both improve for free once
this lands — that's why A is first.

## Key Assumptions to Validate
- [ ] **Haiku categorizes Tamil/Tanglish grievances more accurately than the keyword matcher.**
      Test: run both over the ~60 seeded tickets + a hand-labeled set; measure category + urgency
      agreement vs. a human gold label. If Haiku isn't clearly better on the "Other" bucket and
      inflected forms, A1 isn't worth the call.
- [ ] **The LLM call fits the latency budget without breaking the fast-confirmation UX.**
      The TN-#### receipt already goes out *before* categorization on the singleton-issue fast
      path — confirm A1 on the dedup seam (async, post-receipt) keeps citizen latency unchanged.
- [ ] **Embedding similarity separates real duplicates from same-bucket-different-problem.**
      Test: embed the 42-ticket water cluster + deliberately-different water complaints; confirm
      the threshold folds true dupes and leaves the odd-one-out alone.
- [ ] **Cost is defensible.** Haiku + embedding cost per 1,000 messages should be cents. Confirm
      before wiring, since the goal is "spend where it matters."

## MVP Scope
**In:**
- `web/src/lib/categorize-llm.ts` — Haiku call, strict JSON schema, Zod-validated, falls back to
  keyword `categorize()` on any error/timeout. Env-gated (`INTAKE_LLM=1`) so the offline
  simulator + tests are unaffected, exactly like `LOCALITY_FALLBACK`.
- Store the model's `summary` + `facts` on the ticket (new nullable columns → migration `000N`;
  remember to `db:migrate` prod by hand — Railway does not run migrations).
- Unit tests over a fixture set of real-shaped Tamil messages (mock the LLM) + the keyword
  fallback path.
- A2 as a **second, separately-gated step** (`SEMANTIC_DEDUP=1`) once A1 is proven.

**Out (for the MVP):**
- No change to citizen-facing replies — still fixed templates. A comprehension upgrade, not a
  conversation upgrade.
- No dashboard UI for the new `summary`/`facts` yet (data first, surface later).
- No streaming, no per-message model selection.

## Not Doing (and Why)
- **The clarification chase** — reopens the free-text-to-citizen rule; Karthik still unvalidated.
  Phase-2 bet.
- **Ripping out the keyword matcher** — free, instant, and the fallback that keeps intake alive
  when the model is down. It earns its place.
- **The MLA brief (C) now** — the pitch wow, but built on keyword categories it gives a shallow
  demo you can't trust. Waiting on A, not competing with it.
- **A single mega-prompt doing intake + dedup + reply** — one call, one job. Keep seams separate
  so each is testable and falls back independently.

## Open Questions
- Haiku vs. Sonnet for intake — start Haiku, measure, upgrade only the paths that miss?
- Which embedding model, and where do vectors live — `pgvector` in Supabase (native, keeps dedup
  a single SQL query) vs. an external store? Lean pgvector to keep A2's fold a one-query change.
- Backfill embeddings/summaries for existing open issues, or apply forward only?
