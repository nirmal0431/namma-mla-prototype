# Namma MLA — Build Roadmap (Prototype)

**Goal of this build:** a demo you fully control that makes an MLA say yes to a 90-day pilot.
Not a live service. Fake data only. Optimise for demo-ability, not scale.

**Last updated:** 10 August 2026

---

## Long-term vision (context, not a prototype task)

This product is not MLA-only. The plan is to scale the same bot to **ward councillors
and village panchayat leaders** — a far larger market (tens of thousands vs 234 MLAs),
same core problem. The prototype stays a **single focused MLA-office demo** (the "no
tenancy" rule holds), but honors the vision through cheap **naming hygiene**:

- Use neutral terms in code and copy: **"the office" / "representative"**, not "MLA" hardcoded everywhere.
- Keep the data model free of single-constituency or single-role assumptions baked into logic.
- No tenant tables, no role/level system, no config platform. That is v2+, gated on pilots.

The demo is still dressed as one specific MLA office. Only the internals stay neutral.

## Stack (decided 10 Aug 2026)

One TypeScript app, managed data layer, always-on host.

| Layer | Pick | Why |
|---|---|---|
| Language | TypeScript everywhere | One language for webhook + dashboard; best AI-assisted code quality. |
| App | Next.js | React dashboard + API routes for the Meta webhook in one project. |
| Database | Postgres via Supabase | Relational model (Ticket/Issue/StatusEvent); free tier. |
| Audio storage | Supabase Storage bucket | Voice notes, never deleted, kept out of the DB. |
| ORM | Drizzle | Types the PRD data model cleanly. |
| Hosting | Railway (always-on) | Persistent process for the inbound queue, outbound retry/backoff, rate limiting; gives the public HTTPS URL Meta's webhook needs. |

`run_bakeoff.py` stays a standalone Python calibration tool; it does not need to match the app language.

## The one rule that orders everything

Do not write bot code until the ASR bake-off is done. The Tamil transcription
quality decides your confidence threshold, your cost, whether Tanglish works, and
how big your `needs_review` pile is on stage. Everything downstream depends on it.
So Phase 0 is a gate, not a warm-up.

---

## Phase 0 — Decisions and bake-off (blocking, ~3-5 days)

Nothing here is code you keep. It is the set of answers that make the rest buildable.

- [x] **ASR provider chosen: Sarvam AI.** (Decided 10 Aug 2026.)
- [~] **Sarvam calibration — DEFERRED** (user's call, 10 Aug 2026). Not blocking build. Start with Sarvam's default confidence threshold and adjust later. **Must be done before Phase 5 demo rehearsal**, using ~30 real Tamil samples (mixed dialects + 5-8 Tanglish), to set the threshold and size the `needs_review` pile. Also confirm Tanglish handling then.
- [x] **WhatsApp route: Meta WhatsApp Cloud API direct, no BSP.** (Decided 10 Aug 2026.) Free API, first-class voice-media webhooks, no markup or lock-in. You handle Meta Business Manager setup and webhook hosting yourself.
- [x] **Sender number resolved:** buy a new dedicated phone number and register it directly on the Meta WhatsApp Cloud API (via Meta Business Manager). Not a borrowed everyday number. (Decided 10 Aug 2026.)
  - Still needed: a **verifiable business entity** to attach the number to for Meta Business verification. Trusted contacts help supply this.
  - The number is dedicated to the demo, so the Phase 5 self-announcement and real-grievance refusal have no collision with anyone's real customers.
  - Note: only the bot's number needs the API/Business account. Citizens use plain WhatsApp and install nothing.
- [x] **Category list frozen (8), stored as data not hardcoded enums** (so a councillor/panchayat version can carry a different list). "Other" expected 15-25%, not a failure. Urgency (Normal/Urgent) is a separate flag.
  1. Water / தண்ணீர்
  2. Electricity / மின்சாரம்
  3. Roads / சாலைகள்
  4. Drainage-Sanitation / வடிகால்-துப்புரவு
  5. Ration-PDS / ரேஷன்-பொது விநியோகம்
  6. Pension-Welfare / ஓய்வூதியம்-நலன்
  7. Certificates-Patta / சான்றிதழ்-பட்டா
  8. Other / மற்றவை
- [x] **Ward list frozen (4, DEMO PLACEHOLDERS)** — politically neutral names, swappable in one place when a real constituency is chosen. Fixed list (not free text) to prevent spelling-variant bad merges.
  - Ward 1 Gandhi Nagar / காந்தி நகர்
  - Ward 2 Kaveri Nagar / காவேரி நகர்
  - Ward 3 Thendral Nagar / தென்றல் நகர்
  - Ward 4 Meenakshi Nagar / மீனாட்சி நகர்

**Exit gate:** WhatsApp route chosen (Meta Cloud API direct), category and ward lists frozen. Sarvam calibration is deferred to before Phase 5. If Sarvam word accuracy later proves unusable even on clean samples, stop and rethink the pitch.

---

## Phase 1 — Data model and seed (~2-3 days)

Build the skeleton first. This is the part that must be right, because merge/split
depends on it and it is the hardest thing to change later.

- [x] Scaffolded the Next.js (TypeScript, App Router, Tailwind) app in `web/`. Drizzle + postgres.js installed. Pushed to the repo.
- [x] Five entities built as Drizzle schema (`web/src/db/schema.ts`): `Citizen`, `Ticket`, `Issue`, `StatusEvent`, `OutboundMessage`, plus `counters`.
- [x] Core rule enforced: **Ticket and Issue separate**. Status authoritative on Issue, propagates to Tickets.
- [x] `StatusEvent` and `OutboundMessage` are append-only logs.
- [x] `TN-####` generator (`web/src/lib/reference-code.ts`) backed by a `counters` row a reset never rewinds.
- [x] Seed script (`web/scripts/seed.ts`): ~60 tickets, 4 wards, 8 categories, one 42-ticket water cluster + 2 medium clusters.
- [x] Reset command (`web/scripts/reset.ts`): clears data, preserves the counter.
- [x] Initial SQL migration generated (`web/drizzle/0000_init.sql`); typecheck passes.
- [x] **Runtime verified against live Supabase** (project `namma-mla-prototype`, ap-south-1, session pooler). Applied migrations (`db:migrate`), enabled RLS (`harden`), seeded and verified: 16 issues, 64 tickets, 42x water cluster, 7 needs_review, RLS on all 6 tables.

**Exit gate: PASSED.** Data layer is live. Seed/reset/verify all work against Supabase.

---

## Phase 2 — Staff dashboard (~1 weekend)

Build this before the bot. The dashboard is what you actually show on screen, and
it lets you see the seeded data working before any WhatsApp wiring exists.

- [x] One screen. List of Issues, sorted urgent-first then oldest-first. (`src/lib/queries.ts`, `src/components/issues-board.tsx`)
- [x] Row: category, short summary, report count, ward, status, age in days.
- [x] Tap a row to expand: full transcript, audio playback, constituent tickets, status buttons. (`src/components/issue-card.tsx`)
- [x] Status change is one tap. No confirm dialog, no save button. `closed_no_action` reveals a fixed-list reason picker. (`setIssueStatus` in `src/lib/actions.ts`)
- [x] Filter by status and category. No search.
- [x] Merge two Issues, and **split a wrongly-merged ticket back out**. (`mergeIssues` / `splitTicket`, transactional.) Manual merge candidate list is same-category (any ward) — a staff judgement, unlike Phase 4's category+ward auto-dedup.
- [x] Inline transcript correction for `needs_review` tickets. Editing marks `transcript_edited`, clears the review flag, and NEVER touches `audio_url` (transcript is derived data).
- [x] `needs_review` rows are visually flagged (gold border + badge).
- [x] Age indicator: header shows open count + age of the oldest open Issue.
- [x] Shared passcode gate (`src/lib/auth.ts`, `/login`). Cookie only, not a user system.
- [x] Brand: teal + gold (`src/app/globals.css`). Not any party palette.

**Exit gate: PASSED (with one seed note).** Runs the whole staff story on seeded data, zero WhatsApp: sign in, see the list, expand, change status (verified live end-to-end — write → propagate to tickets → auto-refresh, header count updates), merge, split. Typecheck + production build clean.

Notes / follow-ups:
- **Audio playback is a placeholder.** Seed `audio_url` is `seed://…` (no real files); the UI shows an honest "audio (demo placeholder)" state. Real playback lands in Phase 3 when Supabase Storage holds actual voice notes.
- Live merge/split were verified by build + logic parity with the (live-verified) status action, not clicked through end-to-end in this session (browser-pane coordinate scaling made automated clicks unreliable). Worth one manual click-through before the demo rehearsal.

---

## Phase 3 — WhatsApp intake and the citizen loop (~3-5 days)

Now wire the bot to the model you already trust.

**Built offline-testable (no credentials / hosting yet).** Sarvam and WhatsApp
sit behind interfaces that stub when keys are absent (`web/src/lib/config.ts`),
so the whole loop runs against real Supabase with a simulated Meta webhook.
Flip to live by filling `web/.env.local` — no code change. Drive it with
`npm run simulate`.

- [x] Inbound text and voice on one number. Webhook `GET`/`POST` at `web/src/app/api/whatsapp/route.ts`; Meta payload -> normalized inbound. Signature + verify-token in `whatsapp/verify.ts`.
- [x] First-contact Tamil greeting explaining what the number does. (`templates.ts`)
- [x] One inbound message creates one ticket (+ its own Issue). Follow-up within 10 min attaches as a note. (`intake.ts`; window is a PRD-flagged guess, `FOLLOW_UP_WINDOW_MS`.)
- [x] Reject images/video/docs/stickers/location with one Tamil reply. No ticket.
- [x] Voice over 120s: flagged `truncated` (`MAX_VOICE_SECONDS`). Actual first-120s trimming happens at live wiring (needs the real audio bytes).
- [x] ID confirmation sent BEFORE transcription (<=10s target). Tamil, contains the ID, tells them to send it back to check status. Logged to `OutboundMessage`.
- [x] **Never auto-reply with the transcript.** Confirmation is receipt-only.
- [x] ASR (`asr/sarvam.ts`) stores audio + transcript + confidence + language; below `NEEDS_REVIEW_THRESHOLD` (0.6, pre-calibration) -> `needs_review`. Audio never deleted (retained as a durable ref).
- [x] Auto-categorise into the 8 categories + urgency (`categorize.ts`). OFFLINE default is a Tamil/Tanglish keyword matcher; the "cheap fast model" drops in behind the same signature. Both staff-overridable.

**Exit gate: PASSED offline.** `npm run simulate` runs seven scenarios; a
Tamil voice note becomes a ticket with a TN-#### ID + confirmation and lands in
the dashboard with transcript, confidence, and needs_review flagging. Text,
follow-up-attach, unsupported-rejection, and truncation all verified. lint +
typecheck + build clean.

Notes / follow-ups before live:
- **Live wiring TODO:** register the Meta number + webhook URL (Railway), add Sarvam key, and upload audio to a Supabase Storage bucket (`media.ts` currently returns a `stub://` / `meta://` ref; dashboard shows an "audio (placeholder — no file yet)" state for any non-http URL). Then trim voice to 120s using the downloaded bytes.
- **Sarvam confidence threshold** is a starting guess (0.6); calibrate on ~30 real samples before the Phase 5 rehearsal (CONTEXT.md).
- **Categoriser ambiguity:** a message with both drainage and water words (e.g. "சாக்கடை ... தண்ணீர்") tags water first. PRD says pick one; staff override in one tap. The LLM classifier will handle this better.
- Dashboard fix folded in: ticket detail now shows `rawText` for text tickets (was voice-transcript-only).

---

## Phase 4 — Dedup, status replies, and auto-updates (~3-4 days)

The features that make the pitch land, on top of a working loop.

**Built offline-testable**, on the same stubs as Phase 3. `npm run simulate` now
also drives the four Phase 4 behaviours; core status-change logic was lifted out
of the staff action into `src/lib/status.ts` so the simulator can trigger a
status change end-to-end (it can't hold the staff auth cookie).

- [x] **Duplicate detection:** each new ticket folds into a matching OPEN Issue — same category + ward, last 30 days, biggest cluster wins — bumping its count instead of spawning a second Issue. (`src/lib/dedup.ts`, `dedupTicket`.) In this prototype the "threshold" IS category+ward+recency+open; the LLM classifier sharpens the category signal behind the same seam. Text dedups on creation; voice after ASR (once category is known). Live intake is ward-less (no ward auto-detection — out of scope), so live fold needs a ward; the simulator sets one to exercise it.
- [x] Merged citizens still get their own ID + own confirmation; only the Issue link changes; the folded ticket adopts the parent's status. **Never told they were merged.** Merge/split stay silent (no auto-update) for the same reason.
- [x] **Status check:** an inbound text carrying a `TN-####` code (incl. a forwarded confirmation) returns current status + last-change date in Tamil. Unknown ID gets a Tamil not-found reply. Checked before greeting/follow-up; creates no ticket. (`parseReferenceCode`, `statusCheckReply`.)
- [x] **Auto status-update:** every real Issue status change fires a fixed Tamil message to every linked citizen. Staff write nothing. (`applyIssueStatus` -> `notifyStatusUpdate`.) A re-tap of the same status is a no-op (no message).
- [x] Fixed Tamil templates only, ID + status substituted in (`status_update`, `status_check_result`, `status_not_found`). **No LLM text to citizens.** Citizen-facing status/reason strings live in `templates.ts`, separate from the staff-only labels.
- [x] `closed_no_action` requires a reason from the fixed list; its Tamil text is included in the update message.
- [x] Rate limit: max one auto-message per ticket per hour (checked against `OutboundMessage`).

**Exit gate: PASSED offline.** `npm run simulate` shows: a new water/ward_1 report folds into the seeded cluster (report_count 42 -> 43); a citizen sends their ID back and gets status + date; an unknown ID gets not-found; a standalone ticket moved to `in_progress` produces the citizen's Tamil `status_update`. lint + typecheck + production build clean.

Notes / follow-ups before live:
- **Ward on live intake:** real intake creates ward-less tickets, so category+ward auto-dedup only fires once a ward is known (staff assignment, or a future ward step). Null-ward tickets still dedup against each other (same category, both ward-null). The demo drives warded dedup via the simulator.
- **Big-cluster fan-out:** changing the 42-ticket water cluster's status messages all 42 (now 43) linked citizens — correct, but a heavy action. Fine for the demo; the per-ticket hourly rate limit prevents repeat spam.

---

## Phase 5 — Safety, edge cases, and demo hardening (~2-3 days)

The stuff that makes it safe to point at a real person in a meeting.

**Built offline-testable**, same pattern as Phases 3-4; `npm run simulate` now
drives the safety scenarios too (emergency, non-grievance, demo refusal,
resolved→new). New safety classifier `src/lib/safety.ts`; demo gate in
`src/lib/config.ts`; a `citizens.last_notice_at` column (migration
`drizzle/0001_*.sql`, applied) backs the quiet window.

- [x] **Demo self-announcement + real-grievance refusal:** a number NOT on `DEMO_ALLOWLIST` gets a Tamil notice ("this is a demo, not monitored; real grievances → CM Helpline 1100") and **no ticket** (`isDemoTester`, `demoNotice`). The gate is off when the allowlist is empty (offline dev / simulator); set the env to presenter numbers before a live demo. Blocks voice BEFORE ASR, so a stranger's note costs nothing.
- [x] **Emergency routing (MVP):** medical/violence/threat-to-life language → a reply pointing to 108/100/101/112, never "the office will handle it" (`isEmergency`, `emergencyNotice`). Runs for EVERYONE before the demo gate (safety wins over demo framing). Text: pre-ticket. Voice: post-ASR (also fires the emergency reply).
- [x] Non-grievance (greeting/thanks/spam): classified, one Tamil nudge, no ticket, then quiet for an hour (`classifyInbound`, `nonGrievanceReply`, `last_notice_at`). Conservative — anything not clearly a greeting falls through to a real grievance.
- [x] Citizen replies to a **resolved** ticket with a new problem → new ticket, not an append (`recentOpenTicketFor` restricts the follow-up window to open tickets).
- [x] **Outbound retries with backoff, then marks `failed`.** `sendWithRetry` in `whatsapp/client.ts`: up to 3 attempts, exponential backoff, retries only transient errors (network / 5xx / 429), then leaves `delivery_status = failed` on the OutboundMessage row.
- [~] **Inbound queue on API failure + dashboard surface for failed outbound — DEFERRED to live wiring.** Both need the always-on Railway process and real send failures to be meaningful; offline the send always "succeeds", so there is nothing to surface or retry yet. The webhook already returns 200-and-logs so Meta doesn't duplicate-retry. Wire the durable queue + a dashboard "failed messages" badge when the number goes live.
- [~] **Rehearse the full demo twice in one day** — the mechanism is verified (`reset` + `seed` + `simulate` runs clean from a fresh state, counter preserved); the actual twice-through dry run is an operator task right before the pitch.

**Exit gate: PASSED offline** (bar the two live-gated items above). `npm run simulate` from a fresh `reset`+`seed` runs all scenarios clean: a real grievance from a non-allowlisted number is refused to 1100 with no ticket, an emergency phrase routes to 108/112 with no ticket, a greeting gets one nudge, and a reply to a resolved ticket opens a fresh one. lint + typecheck + production build clean.

Notes / follow-ups before live:
- **Stranger emergency by VOICE** from a non-allowlisted number is refused at the demo gate (→ 1100) BEFORE ASR, so it does not reach the emergency router. Acceptable: the demo number isn't public, and 1100 still redirects. Text emergencies route to 108/112 for everyone.
- Emergency/non-grievance are conservative keyword matchers (`safety.ts`); the LLM classifier can sharpen both behind the same signatures. Calibrate the emergency list alongside the Sarvam samples.

---

## Phase 6 — Pitch assembly (parallel, not blocking)

- [x] **11-slide deck built** — `Namma-MLA-Pitch.pptx` (repo root), editable PowerPoint, teal+gold (no party palette), **no pricing on any slide**. Flow: title → citizen problem → office problem → the insight (legible/trackable/countable) → citizen loop → staff screen → the 42→1 dedup hero → private-by-default → safety → the 90-day-pilot ask → one-sentence close. Speaker notes on every slide. Validated (structure + per-slide visual QA via Quick Look render). Regenerate with `scratchpad/build_deck.js` (pptxgenjs).
- [x] Frame held throughout: "your office is drowning in paper and gets no credit for work it already does." Never "transparency" or "accountability." Private-by-default gets its own slide answering the MLA's unspoken fear.
- [x] **Live demo scripted around the big water cluster.** Two deliverables: a runnable paced driver `web/scripts/demo.ts` (`npm run demo`, Enter between beats) and a presenter run-of-show `Namma-MLA-Demo-Script.md` (repo root). Path A (controlled laptop demo, no live WhatsApp). Five beats: dedup fold 42→43 · forward-to-check status (no typing) · emergency→108/112 · demo-gate refusal→1100 · one-tap resolve fans a Tamil update to every linked citizen. Maps to slides 7/9/8; verified clean via `npm run demo -- --auto`.
- [~] Line up the highest-value input the whole project is missing: **one conversation with a real MLA office staffer** about how they handle petitions today. **Interview guide drafted** (`Namma-MLA-Staffer-Interview.md`): don't-pitch rules, assumption-by-assumption question sections, kill-criteria, and a soft door to a Path A demo. *(A staffer role-play already surfaced one fix — status check must be a forward, not a re-type.)* **The real interview is still unheld — this is now the single highest-value next action.**

---

## What you are explicitly NOT building now

Real auth, DPDP consent flow, photo attachments, ward auto-detection, staff assignment,
SLA timers, weekly digest, Excel export, audit log, IVR, multi-tenancy, any public view.
All of it is v2, gated on a signed office commitment.

---

## Critical path, compressed

```
Phase 0 (bake-off + decisions)  ← blocking gate
        │
Phase 1 (data model + seed)
        │
Phase 2 (dashboard on seeded data)
        │
Phase 3 (WhatsApp intake + ASR)
        │
Phase 4 (dedup + status + auto-updates)
        │
Phase 5 (safety + demo hardening)
        │
   Demo-ready

Phase 6 (deck + staffer interview) runs in parallel throughout.
```

Rough total: 3-4 focused weeks of building after Phase 0 clears, assuming AI-assisted
single-builder pace. The staffer interview and ASR bake-off are the two things that
can invalidate the plan, so they come first and run early.
