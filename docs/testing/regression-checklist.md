# Namma MLA — Full Regression & Test Plan

> Master checklist for the pre-pitch testing phase. Work top-to-bottom; tick each box, note the ticket/result in the margin. Anything that fails gets a line in **§F Findings**.
>
> **Env facts (from CONTEXT.md):** prod = `namma-mla-prototype-production.up.railway.app` (Railway auto-deploys `main`) · bot number **+1 555 676 2480** · prod Supabase `jwugtoqvjuqpreqmilqk` · dashboard login `…/login`, passcode `changeme` · next TN mint ≈ **TN-2893**.
>
> **Golden rules while testing** — never break these:
> - Migrations are **manual** — a new `000N_*.sql` must be `npm run db:migrate`'d to prod *before* deploy, or inbound silently breaks.
> - `DEMO_ALLOWLIST` must hold your test numbers before any live send, or the gate is OFF (every sender mints a ticket) **or** ON-wrong (your number refused to 1100). Verify FIRST.
> - A prod **reseed wipes the real TN proof tickets** — do not `npm run reset`/`seed` against prod without explicit go-ahead.
> - Never `npm ci` on Railway/CI (Mac lockfile → Linux `EBADPLATFORM`).

---

## §0 · Pre-test setup

- [ ] `cd web && npm test` → **174 pass**, `npx tsc --noEmit` clean, `npm run lint` clean (baseline before any change).
- [ ] Confirm the prototype-mark removal is **committed + deployed** (or consciously testing against the pre-removal prod). *(see §E)*
- [ ] Decide test-number strategy: which real numbers are "citizens" for live tests, and whether `DEMO_ALLOWLIST` is empty (open) or scoped.
- [ ] Have a throwaway read-only poller ready to inspect prod (`outbound_messages`, `tickets`, `pending_intakes`) — delete after. Do **not** commit it.
- [ ] Note the current TN counter and existing prod tickets so you can tell new mints apart.

---

## §A · Live WhatsApp end-to-end (real number → dashboard → Tamil reply)

Each row = send from a real phone, watch the dashboard + the reply bubble. The 5 core paths were proven earlier; re-prove them against the *current* deployed build.

### §A.0 — Setup for the 3-phone session

**Two DIFFERENT allow-lists — don't confuse them:**
1. **Meta recipient list** (Meta side): the bot is a Cloud API *test* number, so Meta only delivers replies to phones you've **added + OTP-verified** in the WhatsApp API setup ("To" numbers). **Add all 3 test phones there first**, or their inbound creates a ticket but the reply never arrives.
2. **`DEMO_ALLOWLIST`** (our side, Railway env): comma-separated **E.164 with leading `+`**, no spaces — e.g. `+91XXXXXXXXXX,+91YYYYYYYYYY`. Exact string match against the normalized inbound. Empty = gate OFF (everyone mints).

**Number roles** (label your phones 📱A / 📱B / 📱C):
| Phone | Role | On DEMO_ALLOWLIST? |
|---|---|---|
| 📱A | New citizen — full onboarding, voice, status-by-forward | ✅ yes |
| 📱B | Duplicate + reuse | ✅ yes |
| 📱C | Gate refusal + emergency, THEN photos | ❌ start OFF → add later |

- **Ideal:** at least 📱A has **never messaged the bot** (else it reuses its known locality and skips the pending/onboarding flow). If all 3 are already known, clear one (scoped-delete script, run by owner; TN counter is preserved so codes never reuse).
- **Note the WhatsApp locale** of the test phones: the status line says the English word "Forward"; a Tamil-locale phone's button reads முன்னனுப்பு (open follow-up).

**Initial env:** `DEMO_ALLOWLIST = +A,+B` (📱C deliberately off). Wait for the Railway redeploy before sending.

### §A — Test rounds (in order)

**Round 1 — Gate + safety (📱C, OFF allowlist)**
- [ ] 📱C sends a normal grievance → **demo refusal → CM Helpline 1100, NO ticket**.
- [ ] 📱C sends an emergency-text (e.g. accident/fire) → **108/112 reply** (text emergencies route for everyone, before the gate).

**Round 2 — New-citizen onboarding (📱A)**
- [ ] 📱A sends "தண்ணீர் வரலை" (no area) → **pending, NO TN**, tap-or-speak locality list.
- [ ] Tap உத்திரமேரூர் → **ticket mints**, TN + confirmation + Forward line.
- [ ] (alt) tap escape → **voice note** of the village → mints (voice/ASR path).
- [ ] 📱A **forwards** its confirmation bubble → **Tamil status, NO new ticket**.

**Round 3 — Dedup + reuse (📱B)**
- [ ] 📱B sends same category+locality as 📱A → **folds, count 2**, keeps own TN, not told.
- [ ] 📱B sends a 2nd grievance, different category, NO area → **instant located** via reuse (no locality Q).

**Round 4 — Photos + AI (add 📱C: set `DEMO_ALLOWLIST = +A,+B,+C`, wait for redeploy)**
- [ ] 📱C captioned photo → categorised grievance + attachment thumbnail.
- [ ] 📱C bare photo → "Other" needs-review ticket.
- [ ] 📱C another photo on the open ticket → **attaches** (follow-up).

**Throughout — dashboard (owner + I watch live)**
- [ ] Each ticket appears; **AI-read panel** shows bilingual `ai_summary` (INTAKE_LLM=1).
- [ ] 📱A+📱B water cluster → expand → **Generate cluster brief** → deterministic bilingual brief.
- [ ] Change cluster status → both citizens get the Tamil update; **rate-limit** holds (no double-send).
- [ ] **Split** 📱B back out → separate issue; **merge** back.

### A1 — Intake paths
- [ ] **New citizen, text, area named** → instant located ticket, Tamil confirmation + Forward line, correct category/locality. (prevention path)
- [ ] **New citizen, text, NO area** → held as `pending_intakes`, **no TN**, gets the tap-or-speak locality list (9 localities + "என் ஊர் இங்கே இல்லை" escape row).
- [ ] **Pending → tap a village** → ticket mints now, folds/creates correctly.
- [ ] **Pending → tap escape → speak village** → ASR resolves → ticket mints.
- [ ] **Pending → escape → voice miss ×1** → same list re-offered (locality-retry), still waiting; after 3 misses → handed to staff, row kept, no junk ticket.
- [ ] **Voice note, Tamil** → ASR transcribes, category + summary correct, `needs_review` flag behaves (low confidence / >120s truncation).
- [ ] **Photo, captioned** → categorised grievance. **Bare photo** → "Other" needs-review ticket. **Photo follow-up** → attaches to open ticket.
- [ ] **Returning citizen, no area** → reuses last-known locality, instant mint, **no locality question**.

### A2 — Dedup / clustering
- [ ] Two same-category + same-locality reports → **fold into one Issue**, count bumps, folded citizen keeps own TN + confirmation, **never told they were merged**.
- [ ] Different category OR different locality → stays a separate Issue.
- [ ] Fold only into an **OPEN** Issue (resolved cluster does not adopt new reports).

### A3 — Status & replies
- [ ] **Status-check by FORWARD** (forward the confirmation bubble) → Tamil status + last-update date, **no new ticket**.
- [ ] Forward an **unknown/garbled** code → Tamil not-found, no ticket.
- [ ] Staff changes an Issue status → **every linked citizen** gets the fixed Tamil update; one-per-ticket-per-hour rate limit holds (no spam on a big cluster).
- [ ] Reply to a **resolved** ticket → opens a fresh ticket.
- [ ] **Canned replies** (acknowledged / need-location / forwarded-dept) reach the citizen as fixed Tamil; no free text ever sent.

### A4 — Safety & gate
- [ ] **Emergency** language (text) → 108/100/101/112 reply, no ticket, for everyone.
- [ ] **Non-grievance** (greeting/thanks/spam) → one Tamil nudge, no ticket, quiet for an hour.
- [ ] **Demo gate**: with `DEMO_ALLOWLIST` set, a non-listed number is refused → CM Helpline 1100, no ticket.

### A5 — AI layers (env-gated)
- [ ] **A1 semantic intake** (`INTAKE_LLM=1`): Gemini sharpens category + writes bilingual `ai_summary`; keyword fallback on any failure never breaks intake. AI read visible in expanded ticket + pending queue.
- [ ] **Copilot cluster brief** (`COPILOT=1`): expand a multi-ticket cluster → Generate/Refresh brief → bilingual 2–3 line summary; **every number in it is deterministic** (report count, localities, days, risk flags), model only phrases. Stale marker appears when the cluster grows.
- [ ] With both flags **unset**, the app renders exactly as before (no panels, no network).

---

## §B · Dashboard UI / UX walkthrough

Run each at **desktop 1280px + mobile 390px**, **dark + light**. Watch console for errors on every screen.

### B1 — Dashboard (`/`)
- [ ] Summary strip: Open / Urgent / Received / In-progress / Resolved counts reconcile; chips **toggle status filter**, second tap clears.
- [ ] Category pill row filters independently; combined with status filter works.
- [ ] URL-backed filters (`?status` / `?category` / `?urgent` / `?locality`) are shareable; dismissable locality chip.
- [ ] Grievance-loud rows; severity rail (blue=open, yellow=urgent, muted=resolved); single-ticket shows TN, clusters show report badge.
- [ ] Expand a ticket: AI read panel, per-report rows, status controls (STATUS eyebrow), Locality + Merge under ORGANISE, **Split out pushed right** of Correct transcript.
- [ ] Resolved & closed section demoted below active workload.
- [ ] **Coinbase re-skin verify**: category icon = filled blue circle + white glyph; Resolved pill = green; no status dots on pills or summary strip; Sign out is a pill.

### B2 — Empty / loading / error states
- [ ] **Loading** skeleton (route-specific for insights/reports; root for dashboard).
- [ ] **Empty · day one** ("No reports yet") vs **Empty · all caught up** (past work) — distinct.
- [ ] **Empty · no filter match** → one-tap Clear filters.
- [ ] **Error boundary** (`error.tsx`) renders "nothing was lost", retry works (Next 16 `retry` prop).
- [ ] **Connection banner**: offline notice + back-online toast on real `online`/`offline` events.
- [ ] **Inline action states**: spinners on status change / canned reply (Sending → Sent ✓ → failed, incl. "WhatsApp 24-hour window closed").

### B3 — Staff mutations (click each end-to-end)
- [ ] **Set status** (received → in_progress → resolved → closed_no_action w/ reason from fixed list).
- [ ] **Set locality** (type-to-filter over 130, whole cluster) + **Locate pending intake** from the pending queue.
- [ ] **Merge** two issues → tickets move, count recounts, urgency = either-urgent. **Split** a ticket back out → new Issue, parent recomputes.
- [ ] **Correct transcript** → sets edited text, clears needs_review, **never touches audio_url**.
- [ ] **Auth guard**: mutations fail when not logged in.

### B4 — Insights (`/insights`)
- [ ] Credit ledger tiles (Reports received / Consolidated / Acted on / Resolved) — solid-circle icons, forward-arrow on Acted on, green Resolved; **no backlog/red number**.
- [ ] Locality pressure rows with rank badges drill through to `/?locality=…`; each ledger tile drills to the right filter.
- [ ] Day-one empty ("No reports yet") panel.

### B5 — Reports (`/reports`)
- [ ] Period presets (This/Last week, This/Last month) — IST-aware windows, URL-backed.
- [ ] Elevated brief card (deterministic one-liner, **no LLM**); loudest localities drill through.
- [ ] **Quiet window** (e.g. `?period=last_month` on a slow window) → green calm card, muted zeros, "loudest" hidden. Reads as calm, never failure. **No deltas.**

### B6 — Nav / shell
- [ ] Sidebar route-aware active state; Insights/Reports real links; mobile hamburger drawer sits on a **solid panel over backdrop** (portal fix), Esc + backdrop-click close.
- [ ] Header identical across all 3 screens (shared PageShell); theme toggle persists per-browser; Sign out works.
- [ ] **No prototype/demo marks anywhere** (banner, sidebar card, login line all gone).

---

## §C · Automated test coverage — gap audit

Current: **174 tests**, 13 files, PGlite-hermetic. Covered: safety, categorize, categorize-llm, dedup, status, intake, actions, copilot, locality, reference, reference-code, route-parse, period-report.

Candidate gaps to assess (decide per item: add test / accept / defer):
- [ ] **`templates.ts`** — no direct test file. Assert the exact Tamil strings + substitutions (TN code, status, locality, "Forward") so wording can't silently drift.
- [ ] **`storage.ts`** — media upload URL building / gate (`storageLive`); mock the REST call.
- [ ] **`whatsapp/client.ts`** — outbound retry/backoff → `failed`, interactive list payload shape, `list_reply` parse (partly via route-parse?).
- [ ] **`pending_intakes` full lifecycle** in one integration test: hold → retry ×N → give-up → staff locate → mint.
- [ ] **Locality reuse** (`lastKnownLocalityFor`) across a second grievance — integration.
- [ ] **Config gates** (`isDemoTester`, `copilotEnabled`, `intakeLlmEnabled`) truth table.
- [ ] Any server action added since the last coverage pass (verify all 10 in `actions.ts` are exercised).
- [ ] **CI still green** on the branch carrying test additions.

---

## §D · Cross-cutting regression sweep

- [ ] `tsc --noEmit` + `lint` + `next build` clean.
- [ ] All 174 (+new) tests pass locally and in CI.
- [ ] No console errors on any of the 5 routes, dark + light, desktop + mobile.
- [ ] Prod DB integrity after live tests: no orphan `pending_intakes`, TN counter monotonic (never reused), no stray junk "Other" tickets.
- [ ] Reference-code counter preserved if any test-number cleanup was done.
- [ ] `DEMO_ALLOWLIST` returned to intended state after testing.

---

## §E · Deploy state of the prototype-mark removal

- [ ] Removal branch/commit created (UI-only, no migration).
- [ ] CI green.
- [ ] Merged to `main` → Railway auto-deploy → verified live: no banner, no sidebar card, no login demo line.
- [ ] Privacy page (`/privacy`) line left as-is (owner decision, 22 Aug) — legal disclaimer, not a UI badge.

---

## §F · Findings (log anything that fails here)

| # | Area | What happened | Expected | Severity | Status |
|---|------|---------------|----------|----------|--------|
| F1 | Intake · follow-up window | A different-category grievance (electricity) sent ~3 min after a water ticket (TN-2895) was folded into that ticket as a follow-up ("added to TN-2895"), not opened as a new ticket. Citizen thinks they filed electricity; staff see no electricity issue. | Debatable: a clearly different category within the 10-min window arguably should mint a new ticket, not attach. | Medium (product decision) | Open — flagged 22 Aug live test |
| F2 | Insights · copy | Credit line reads "**1 reports** the office didn't have to handle twice" — plural noun with a singular count. | "1 report" (singular) when count == 1. | Low (copy polish) | Open — flagged 22 Aug live test |
| F3 | Intake · copy (enhancement) | A bare "Hi" hits `nonGrievanceReply`, which has no identity line — it opens straight with "send your problem," so a "Hi"-first citizen never learns what the number is. | Add a 2-line intro (what this number is + what you can report: water/electricity/roads/drainage) before the how-to; align `greeting()` to match. Keep neutral ("your area office") + add an `OFFICE_NAME` config value for real deployments. Owner-approved copy 22 Aug. | Medium (onboarding UX) | Open — batch |
| F4 | Safety · emergency matcher (`safety.ts` `EMERGENCY_HINTS`) | "உயிருக்கு ஆபத்து, உதவி செய்யுங்கள்" was NOT detected as emergency (`isEmergency=false`). Cause: the hint "உயிர்" carries the pulli (ர்) so inflected forms (உயிருக்கு / உயிரை / உயிரோட) don't substring-match; and "ஆபத்து"/"உதவி" aren't in the list. In prod (gate off) this life-safety message would become an "Other" grievance ticket instead of routing to 108/112 — the exact false-negative the module warns is "the costly one". | **DECISION 25 Aug — layer LLM on keywords, don't replace.** (1) NOW: widen `EMERGENCY_HINTS` — shorten "உயிர்"→"உயிர" (catch inflections, like ஆபத்து→ஆபத்), add "ஆபத்து"/"ஆபத்"/"அவசர"/"காப்பாத்"; weigh "உதவி" carefully. (2) THEN, with the Gemini work: add a gated LLM emergency check **OR-combined** with keywords — `isEmergency = keywordMatch OR (SAFETY_LLM on AND llmSaysEmergency)`. Keyword stays the always-on/offline floor; LLM raises recall; union (either fires → emergency) because a false positive is cheap. LLM off/failed/throttled → keyword-only, still safe. Provider-agnostic (Gemini→Claude), prompt tuned to genuine threat-to-life only (same discipline that killed the urgency false-positives). NB: emergency runs BEFORE the demo gate, so the LLM call is early — watch the 15 req/min free-tier cap (keyword covers throttling). | **HIGH (safety)** — keyword widen first, LLM layer with Gemini work | ✅ **BOTH PARTS SHIPPED.** Part 1 (keyword widen) PR #34, verified live. Part 2 (LLM layer) PR #36: `safetyLlmEnabled()` gate (`SAFETY_LLM=1`), the intake LLM now returns an `emergency` flag OR-combined with keywords in `prepareGrievance` — rides the existing categorizeSmart call (no extra request), keyword floor + graceful fallback intact. +5 tests. Activate in prod with `SAFETY_LLM=1`. |
| F5 | ASR · Sarvam on prod | A real WhatsApp Tamil voice note ("தண்ணீர் மூணு நாளா வரலை") came back with an EMPTY transcript (conf 0, needs_review) on prod — Sarvam returned no text. Audio fetch + Supabase storage worked (9.5KB stored); the pending/needs_review flow degraded gracefully (nothing lost). But the voice-first core promise silently fails. `callSarvam` swallows the HTTP error (returns empty on any non-OK without logging), so prod logs don't show the status; most likely Sarvam credits exhausted / key invalid. | (a) Check the Sarvam dashboard — credits/key validity — and top up or regenerate. (b) Add error LOGGING in `callSarvam` so a future failure is diagnosable, not silent. (c) Strong evidence to **prioritise the Gemini-ASR migration** (`docs/ideas/gemini-asr-migration.md`). Also note `.env.local` has no `SARVAM_API_KEY`, so local voice intake can't be tested either. **UPDATE 25 Aug:** owner regenerated the Sarvam key + redeployed — STILL empty (tested on 📱B too). Sarvam STT fails consistently (account/plan or OGG-Opus format, not just a stale key). **DECISION: stop chasing Sarvam; the fix is the Gemini-ASR migration** (`docs/ideas/gemini-asr-migration.md`), now promoted from "planned" to the accepted ASR fix. Graceful degradation (audio + needs_review) confirmed working, so voice is safe-but-untranscribed until Gemini lands. | **HIGH (core path)** — Gemini ASR is the fix | ✅ **FIXED & VERIFIED LIVE** (PR #35 + `ASR_PROVIDER=gemini` in Railway). A real WhatsApp voice note now transcribes on prod — TN-2901 "நாலு நாளா தண்ணி வரல." (water, needs_review=false, A1 summary attached), where the same path returned null/needs_review an hour earlier on Sarvam. |

| F6 | Status fan-out · rate-limit granularity | Fan-out is per-TICKET, so a citizen with multiple tickets in one cluster gets N near-identical status updates (📱B has 2 tickets in the cluster → got 2 "in progress" messages for one staff action). | Consider de-duping fan-out per citizen (one update per citizen per status change), or keep per-ticket by design. Minor; rate-limit already caps repeats to 1/ticket/hour. | Low | Open — flagged 25 Aug (also confirms F2 "1 reports" in the merge candidate list) |

## §G · Batch changes to apply after the sweep (owner-directed: no mid-sweep churn)

One PR at the end, then commit the pending CONTEXT.md update as `docs(context)`:
- [ ] **F4 (do first — safety)** — widen `EMERGENCY_HINTS` for inflected/uncovered emergency phrasings.
- [ ] **F1** — decide/implement follow-up-window category guard.
- [ ] **F2** — "1 report" singular in Insights.
- [ ] **F3** — intro copy for `nonGrievanceReply` + align `greeting()` + `OFFICE_NAME` config (neutral default "your area office").
- [ ] Commit the uncommitted **CONTEXT.md** checkpoint.
- [ ] **Delete** the throwaway prod pollers `web/scripts/_verify_live.ts` + `_ai.ts` (keep `clear-test-numbers.ts` only if still handy).
- [ ] Reset `DEMO_ALLOWLIST` to its intended post-test state.
- [ ] Re-run `npm test` + tsc + lint + `next build`; CI green.

*(Planned but separate track: the Gemini-ASR migration — `docs/ideas/gemini-asr-migration.md`.)*
