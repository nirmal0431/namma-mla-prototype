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
|   |      |               |          |          |        |
