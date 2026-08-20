# Namma MLA — Direction B: "Staffer Copilot"

_Ideation one-pager · 20 Aug 2026_

## Problem Statement
**How might we** help a one-person MLA office *act* on a screen full of understood grievances — without re-reading every ticket in a 42-report cluster or holding the whole constituency in their head — by spending the semantic understanding A1 already captured?

## Context: where the staffer is unaided today
- A1 gave every ticket an `ai_summary` + `ai_facts` (what / where / since-when / severity) — but that's shown **per ticket**. A cluster of 42 still reads as 42 separate AI reads. No one *synthesizes the cluster*.
- The staffer triages by scanning the severity rail and category tiles — pure eyeballing. There's no "here's what matters most right now."
- Every staff action (status change, canned reply, escalate) is fully manual. The bot understands the citizen; nothing helps the *worker*.
- All the raw material for a copilot already exists in the DB — this is a **read + synthesize** layer, not a new capture path.

## Recommended Direction
Build a **read-only staffer copilot** that turns the understood-but-scattered data into decisions, starting with **cluster summarization**. When a staffer expands a multi-ticket issue, the copilot produces one paragraph from all its `ai_facts`: how many households, which streets, the time-trend, and any severity flags (elderly / health / safety mentions). It never writes to a citizen and never auto-acts — it *recommends*, and the staffer clicks the controls that already exist.

This is the honest next step after A: A made the machine understand one message; B makes it understand *the pile*. It's deliberately scoped to **synthesis and suggestion**, not conversation — the "no free-text to citizens" rule stays intact, so this ships with the same safety profile as A1 and the Reports brief.

Second, thin follow-on (same seam, once the summarizer is proven): a **priority line** at the top of the board — the single cluster most worth acting on now, scored deterministically from `age × cluster-size × severity`, with the copilot writing only the *why* sentence.

## Key Assumptions to Validate
- [ ] **A cluster summary from `ai_facts` beats reading the rows.** Test: generate summaries over the seeded 42-report water cluster + 2–3 real prod clusters; have the summary answer "how many streets, since when, any urgent flags" correctly vs. hand-reading. If it just restates the category, it's a vitamin.
- [ ] **The facts are rich enough to synthesize.** `ai_facts` is one line per ticket — confirm that N of them actually contain distinct where/since/severity signal, not N copies of "water, our area, normal." If clusters are homogeneous, the summary is thin.
- [ ] **Latency + cost stay demo-safe.** One summarization call per *expanded cluster* (not per inbound), cached until the cluster changes. Confirm it's sub-2s and cents-per-demo, and that it degrades gracefully (show the per-ticket AI reads if the call fails) — same fallback ethos as A1.
- [ ] **The staffer trusts a synthesized number in front of the MLA.** The summary must never invent a count. Counts come from the DB deterministically; the model only *phrases* them (same discipline as the Reports one-liner).

## MVP Scope
**In:**
- `web/src/lib/copilot.ts` — `summarizeCluster(issueId)`: pulls the cluster's tickets + their `ai_facts`, computes the hard numbers (household count, distinct localities/streets, oldest report, severity-flag count) **in code**, and asks the model only to phrase a 2–3 line bilingual brief around those fixed numbers. Gemini for the prototype (same provider seam as `categorize-llm.ts`), Claude for the real version.
- Env-gated (`COPILOT=1` + existing `GEMINI_API_KEY`), OFF by default → simulator/tests/offline never call the network, exactly like `INTAKE_LLM`.
- Any failure → fall back to the existing per-ticket AI reads (no summary panel). Never throws, never blocks triage.
- UI: a **"Cluster brief"** panel at the top of an expanded multi-ticket issue in `issue-card.tsx` (single-ticket issues don't get one — nothing to synthesize), visually neutral like the existing `AiRead` so it never competes with the severity rail.
- Cache the brief on the issue (nullable `cluster_brief` + `cluster_brief_at`, migration `000N` — hand-migrated to prod per the manual-migrate rule) so re-expanding is instant and it only regenerates when the cluster's ticket count changes.
- Unit tests over fixture clusters (mock the model) + the fallback path; the deterministic count math tested separately with no network.

**Out (for the MVP):**
- No citizen-facing text of any kind. No reply drafting.
- No free-text Q&A / ask-your-inbox.
- No auto-actions — the copilot suggests, the staffer clicks existing controls.
- The priority line ships as a **second gate** (`COPILOT_PRIORITY=1`) only after the summarizer is proven.

## Not Doing (and Why)
- **Reply drafter (citizen-facing)** — the highest-value option, but it reopens the parked free-text-to-citizen rule (Karthik unvalidated). "Ship for real" means not reversing a settled safety call for a demo beat. Revisit only after a real staffer interview.
- **Ask-your-inbox Q&A** — great wow, but it's an open-ended NL→query surface that's fuzzy to make trustworthy and slow to ship; a wrong count in front of an MLA is worse than no answer. Parked behind the deterministic summarizer.
- **Next-action recommender as feature #1** — "escalate this" needs a validated model of what an office *should* do, which we don't have without the staffer interview. The deterministic priority line is the safe sliver of it.
- **A copilot chat panel** — a persistent assistant is scope creep; one synthesized brief in the right place beats a chatbot the staffer has to prompt.

## Open Questions
- Where does the brief regenerate — lazily on expand, or eagerly when a ticket folds into the cluster? (Lean lazy + count-hash cache to keep cost tied to what's actually viewed.)
- Does the priority line belong on the board (always visible) or inside Insights (the "where's the pressure" screen that already ranks localities)? Possible overlap with `/insights`.
- Backfill briefs for existing open clusters, or forward-only? (A1 chose forward-only; likely match it.)
