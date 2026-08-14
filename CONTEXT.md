# CONTEXT.md — Namma MLA

> Read this before touching anything. It exists so a fresh session doesn't re-litigate settled decisions or drift from the point of the product.

**Last updated:** 14 August 2026 (**Dashboard a11y fix shipped to main + pushed (`8d7a00b`) — dark-mode WCAG-AA contrast.** A live dashboard audit (dark + light, 375px) found one real code issue: three controls used `text-white` on the *bright* dark-theme `--teal`/`--gold-dark` (`issue-card.tsx` — active status button, "Needs review" badge, transcript Save button), measuring **~1.9:1** (fails AA). Fixed by swapping to `text-[color:var(--background)]` to match the filter/Urgent pills that were already correct; **dark-mode contrast now 10.49:1 (measured in-browser)**, light mode unaffected since `--background` flips. tsc + lint clean; pushed to `main` (Railway auto-redeploys). Two audit findings NOT actioned — both are **data, fixed only by a reseed which is gated** (would wipe the real TN-2833/2834 Path B proof): (a) three identical resolved "மின்சாரம் பிரச்சினை" rows (correct dedup behaviour — only OPEN issues fold — but reads as a dup bug on screen); (b) the placeholder seed summaries ("water issue in ward_1"), already the known un-run prod reseed. Earlier: **Test harness shipped & merged to main — PR #9, merge `6952a48`.** First automated tests in the repo: Vitest + PGlite (hermetic in-memory Postgres, never the live Supabase). **103 tests, tsc + lint clean**, covering the whole citizen loop (`safety`, `categorize`, `reference-code`, `reference`, `dedup`, `status`, `intake`) AND every staff mutation (`actions.ts` — merge/split/canned-reply/status/transcript, incl. the auth guard). No bugs found. The one test-surfaced finding — the urgency matcher missing the inflected `ஆபத்தான` — has since been FIXED (stem shortened `ஆபத்து`→`ஆபத்`; commit `b245b87` on main). `npm test` = `vitest run`. **GitHub Actions CI now runs lint + typecheck + all tests on every push to main and every PR** (`.github/workflows/ci.yml`, green on main) — see the **CI** note below. See the **Test harness** note below. Earlier: Dashboard **dark/light redesign** shipped & merged to main (PR #8, merge `b5da0fc`) — dark-first theme system + toggle, slim honest sidebar (+ mobile drawer), elevated stat cards with solid gradient icon tiles, full-colour category tiles, new Fraunces/Public Sans/Noto-Tamil type system; see the Dashboard dark/light redesign section. Earlier the same day: Dashboard **triage reorg** shipped & merged to main (PR #7) and verified live — colour rails + grievance-loud rows + demoted done pile; see the Dashboard triage reorg section. Phases 1–7 shipped on main; **Path B LIVE & FULLY WORKING END-TO-END — real WhatsApp → dashboard ticket → Tamil reply back to citizen. The outbound 401 is FIXED (permanent System User token, expiry Never, now in Railway `WHATSAPP_ACCESS_TOKEN`). Dashboard got a production-grade UI uplift. Phase 7 (photo attachments + staff canned replies + Supabase Storage) merged (PR #6) and deployed green — all live in prod. A dashboard polish pass (toggle-off tiles, mobile summary clamp, header/banner hierarchy) shipped to main (`499c524`) and verified live — see the Dashboard UI uplift section.**)
**Owner:** Nirmal Raj — Tamil Nadu, works in real estate + freelance digital marketing; runs a political consulting brand, Think Politically.
**Repo:** github.com/nirmal0431/namma-mla-prototype (private). App code in `web/`. Build roadmap in `Namma-MLA-Roadmap.md`.
**Builder skill level:** not a professional developer. Builds with AI assistance (Claude Code, Codex). Prefers direct, concise, structured answers. Assume unfamiliarity with backend infrastructure conventions — explain non-obvious ops decisions, don't assume DevOps fluency.

---

## What this is, in one paragraph

A WhatsApp bot that lets a citizen in a Tamil Nadu assembly constituency report a local civic grievance by voice note in Tamil, get a tracking number back, and receive automatic status updates — while the MLA's office sees one deduplicated list instead of a pile of paper. Tamil-first, voice-first, no app install.

## What stage this is at

**Prototype-before-pitch. No MLA partner has committed.**

This is the single most important fact about the project. It means:

- The MVP is a **demo you control**, not a live public service.
- Data is **seeded and fake**. No real citizen data exists yet.
- The demo number must announce itself as a demo and refuse to create tickets from real grievances.
- The purpose of the build is to win a 90-day pilot in a meeting. Optimise for demo-ability, not scale.

Anything that assumes a live deployment (real auth, DPDP consent flow, multi-user, SLA alerting) is **v2, gated on a signed office commitment**. Do not build it now.

**Build progress (11 Aug 2026):** Phase 0 (decisions) and Phase 1 (data model + seed) done. Supabase project live (data model + seeded demo data + RLS). **Phase 2 (staff dashboard) built and shipped** — PR #1 on `phase-2-staff-dashboard`. One protected screen (Next 16 App Router + Drizzle + server actions): issue list urgent-first, expandable rows (transcript, audio placeholder, tickets), one-tap status, merge/split, inline `needs_review` transcript correction, shared-passcode gate, teal+gold. Verified live at 375px/1280px; lint + typecheck + build clean. Next: **Phase 3, WhatsApp intake + Sarvam ASR** (also brings the real audio that retires the placeholder). See the roadmap for detail.

**Phase 3 (WhatsApp intake + Tamil ASR) built and shipped** — PR #2 on `phase-3-whatsapp-intake` (open, branched from the merged Phase 2 on `main`). Built **offline-testable**: Sarvam ASR and the Meta WhatsApp Cloud API sit behind interfaces that stub when env keys are absent (`web/src/lib/config.ts`), so the whole citizen loop runs against real Supabase with a simulated webhook. Flip to live by filling `web/.env.local`, no code change. Drive it: `npm run simulate`. The loop: webhook `/api/whatsapp` (GET verify + POST receiver), first-contact Tamil greeting, one-inbound-one-ticket (+ its own Issue) with 10-min follow-up attach, unsupported-media refusal, ID confirmation before transcription (receipt-only, never the transcript), ASR → store audio+transcript+confidence with `needs_review`/`truncated` flags, keyword categoriser (LLM seam).

**Phases 3 + 4 are now MERGED to `main`** (PR #2 and PR #3, both merged 11 Aug 2026; branches deleted). `main` carries the full citizen loop end-to-end.

**Phase 4 (dedup + status replies + auto-updates) shipped** — same offline-testable pattern, extends `npm run simulate`. Four behaviours: (1) **auto-dedup** — a new ticket folds into a matching OPEN Issue (same category + ward, last 30 days, biggest cluster wins), bumping its count instead of spawning a duplicate Issue (`web/src/lib/dedup.ts`); the folded citizen keeps their own ID + confirmation and is never told. (2) **Status check** — an inbound text carrying a `TN-####` code returns status + last-change date in Tamil; unknown ID → Tamil not-found; creates no ticket. (3) **Auto status-update** — every real Issue status change fires a fixed Tamil message to every linked citizen, staff write nothing (status-change core lifted to `web/src/lib/status.ts` `applyIssueStatus` so the simulator can trigger it; the staff action `setIssueStatus` now wraps it). (4) Rate limit: one auto-message per ticket per hour.

**Phase 5 (safety + demo hardening) built and shipped** — branch `phase-5-safety-hardening`, same offline-testable pattern, extends `npm run simulate`. (1) **Demo gate** (`src/lib/config.ts` `isDemoTester` + `DEMO_ALLOWLIST` env): a non-allowlisted number's grievance is refused with a Tamil demo notice → CM Helpline 1100, **no ticket** (blocks voice before ASR); gate is off when the allowlist is empty so offline/simulator still create tickets — **set DEMO_ALLOWLIST to presenter numbers before a live demo.** (2) **Emergency routing** (`src/lib/safety.ts` `isEmergency`): life-safety language → 108/100/101/112 reply, runs for everyone BEFORE the demo gate; text pre-ticket, voice post-ASR. (3) **Non-grievance** (greeting/thanks/spam): one Tamil nudge, no ticket, quiet for an hour (new `citizens.last_notice_at` column, migration `0001`). (4) **Resolved→new**: a reply to a resolved ticket opens a fresh ticket (`recentOpenTicketFor`). (5) **Outbound retry** with exponential backoff → `failed` (`whatsapp/client.ts`). Two items DEFERRED to live wiring (need Railway + real failures): durable inbound queue, and a dashboard surface for failed outbound.

**Phase 6 (pitch assembly) shipped & merged to main** (PR #5): `Namma-MLA-Pitch.pptx` (11 slides, teal+gold, no pricing), `Namma-MLA-Demo-Script.md` + `web/scripts/demo.ts` (`npm run demo`, Path A 5-beat run-of-show), and `Namma-MLA-Staffer-Interview.md`. The **real staffer interview is still unheld** — highest-value non-code action. **Decision: pitch on Path A (controlled laptop demo) first; build Path B only once an MLA is interested.**

**Path B (live WhatsApp) — LIVE & INBOUND WORKING (12 Aug 2026). Only the outbound reply is still failing (bad token).**

**What's live and proven end-to-end:** a real WhatsApp message from a phone → Meta → the deployed webhook → parsed → categorised → **ticket appears in the dashboard.** Verified twice (dashboard open-count ticked up on each real send). Tickets TN-2833 ("Water problem in my area") and TN-2834 ("Road damage…") were created from Nirmal's phone.

- **Hosting = Railway (NEW project `adorable-passion`, separate from the user's other `Rent A Ride` project).** Service = GitHub `nirmal0431/namma-mla-prototype`, branch `main`, **Root Directory `/web`**, builder **Nixpacks** (Railpack was mid-incident that day; also set **`NIXPACKS_NODE_VERSION=22`** because Next 16 needs Node ≥20.9). Permanent URL: **`https://namma-mla-prototype-production.up.railway.app`**; webhook = that + `/api/whatsapp`. Railway auto-redeploys on push to `main` and on variable changes. Railway's web UI was flaky this day (blank canvas / stale deployment logs / SPA 404 on deep links) — reload / go via the service root if it misbehaves.
- **Meta app `2581671978966779` is PUBLISHED / LIVE.** To publish we had to: add a public **`/privacy`** page (`web/src/app/privacy/page.tsx`, self-hosted at `…/privacy`), set it as the Privacy Policy URL in App Settings→Basic, and set App **Category = "Community and government"**. No business verification was required to publish. Publishing was **necessary** — Meta does not deliver production inbound webhooks to an unpublished app (the dashboard "Test webhooks" button is the only delivery path while unpublished).
- **Webhook registered & verified:** Callback `…/api/whatsapp` + verify token **`8911bf11579fdef909c652a9df6812aa`**, **`messages` field Subscribed**. App-secret signature check passes (real inbound is signed; our route 401s on bad sig, and real messages create tickets, so the secret is correct).
- **Test number claimed via Step-1 "Try it out":** bot number **+1 (555) 676-2480**, **Phone Number ID `1207052575831783`**, **WABA ID `2908014742891655`**. Recipient **+91 90435 05653** (Nirmal Raj) is on the allow-list.
- **THE FIX THAT MADE INBOUND WORK:** the app had to be subscribed to the WABA's webhooks (`POST /v21.0/2908014742891655/subscribed_apps` with a bearer token). Everything app-side (callback, messages field, published) was already correct; this `subscribed_apps` link was the missing piece. This edge is NOT exposed in the use-case UI — needs the Graph API (token) or the Meta DevTools MCP.
- **Railway env set** (via the dashboard): `DATABASE_URL`, `DASHBOARD_PASSCODE=changeme`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_API_VERSION=v21.0`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `SARVAM_API_KEY` (set, 100 credits), `SARVAM_MODEL`, `SARVAM_ASR_URL`, `DEMO_ALLOWLIST=` (empty), `NIXPACKS_NODE_VERSION=22`. NOTE: `WHATSAPP_PHONE_NUMBER_ID` should be **`1207052575831783`** (the claimed test number) — verify it matches; it was stale earlier.

**✅ OUTBOUND 401 — RESOLVED (13 Aug 2026).** The reply (bot → citizen) now sends cleanly. Fix applied: created a permanent **System User token** in Business Settings (ThinkPolitically portfolio) → assigned the app "Namma MLA Prototype" (Manage app / Full access) **and** the WABA "Test WhatsApp Business Account" = `2908014742891655` (Full control) → generated token with **`whatsapp_business_messaging` + `whatsapp_business_management`**, **expiry Never** → pasted into Railway `WHATSAPP_ACCESS_TOKEN` (auto-redeploy). Verified end-to-end: a fresh real WhatsApp send produced an `outbound_messages` row with `delivery_status = sent` (no more `http_401`); the temporary Step-1 "Try it out" token had been expiring within hours, which caused the original failures. Diagnosis method: a throwaway `tsx` script read `outbound_messages` (delivery_status/error_code) from the deployed app's Supabase — deleted after use (scripts/ back to 7 files).

**How to diagnose outbound quickly without Railway's flaky UI:** the deployed app uses the same Supabase DB whose `DATABASE_URL` is in `web/.env.local`. A throwaway `tsx` script in `web/scripts/` (import `./env`, `@/db`) can read `outbound_messages` (`deliveryStatus`, `errorCode`) and `tickets` — delete it after (keep `scripts/` at its original 7 files).

**Dashboard UI uplift (13 Aug 2026) — shipped to main + live in prod.** Took the office dashboard from a flat list to a production-grade triage tool, entirely within the existing teal+gold token system (no new palette, no party colours). Five commits on `main` (`2042d5d`, `0b39ed5`, `080111a`, `6e1cc62`, plus the earlier TN-id wrap fix). All verified: typecheck + lint + build clean, 375px & 1280px, and confirmed live on the Railway URL. Changes:
  1. **Overview stat strip** (`issues-board.tsx`): Open / Received / In progress / Urgent tiles. Received + In progress **partition** Open (numbers reconcile: 9+4=13); Urgent is a cross-cutting flag; Open is a non-clickable headline total. Received/In progress tiles double as one-click filters synced with the pill row.
  2. **Header de-duplicated** (`page.tsx`): no longer repeats the open count; shows only "{n}d / oldest open" (the one metric the strip lacks).
  3. **Triage hierarchy** (`issue-card.tsx`): urgent issues get a gold left-accent bar + URGENT pill (double-encoded, not triple — the icon tile is neutral grey like every row).
  4. **Category icons** (new `category-icon.tsx`): monochrome 16px line-icon set, one family, `currentColor`, deliberately neutral — a scanning aid, never sent to a citizen.
  5. **Refined status pills** (`issue-card.tsx`): tinted wash + status dot + same-hue text (new `--status-*-tint` tokens in `globals.css`; darkened `--status-received` to clear WCAG AA on tint).
  6. **Scroll cap** (`issue-card.tsx`): a cluster with >6 constituent tickets (e.g. the 43-report water issue) caps at `max-h-96` with inner `overflow-y-auto` so the detail scrolls within itself instead of pushing the queue ~3900px down the page.
  Open follow-up considered but NOT done: for very large clusters a right-side drawer / master-detail split beats the inline accordion; the scroll cap is the cheap fix that made the accordion good enough. Skill note: `web/AGENTS.md` warns this is a modified Next 16 build — read `node_modules/next/dist/docs/` before non-trivial framework work.

**Dashboard polish pass (13 Aug 2026) — shipped to main (`499c524`) + verified live in prod.** Three small diffs from a `/design-consultation` audit, all within the existing teal+gold tokens, verified in-browser at 1280px & 375px and re-verified on the Railway URL (toggle-off clicked through end-to-end). (1) **Toggle-off stat tiles** (`issues-board.tsx`): the Received / In progress tiles now clear their filter back to `all` on a second click (functional `setStatus`), instead of dead-ending where the pill row was the only way to un-filter. (2) **Mobile summary clamp** (`issue-card.tsx`): issue summary is `line-clamp-2` on mobile, `sm:line-clamp-1` on desktop, so same-category rows stay distinguishable at 375px. (3) **Header/banner hierarchy** (`page.tsx`): title bumped `text-sm`→`text-base`; demo banner quieted (`bg-gold-tint/50` + thin `border-gold-dark/20`, smaller padding/text) so the brand moment outranks the warning strip. Audit also flagged but did NOT do: distinct all-clear/caught-up empty state (currently identical to a broken-filter empty state — a cheap week-12-adoption reward worth adding later), and the Geist default font is the one un-owned design decision if the dashboard should ever feel "chosen" vs. starter-default.

**Dashboard triage reorg (14 Aug 2026) — shipped to main (PR #7) + verified live in prod.** From a `/design-shotgun` audit that found the queue felt "clumsy, confusing, disorganized": the category was the loud label (redundant with the icon), the actual grievance was muted subtext, two filter systems overlapped (stat tiles + status pill row), and resolved/closed sat at full weight in the open queue. Reorg applied (three files, all in the existing teal+gold tokens, no new palette): (1) **Colour rail** on every row (`issue-card.tsx`) encodes severity — gold=urgent, teal=open, grey=resolved/closed — the primary triage cue so the eye scans the left edge. (2) **Grievance is now the loud line**; category demoted to a small uppercase meta label. (3) **Elevated finish**: soft-shadow cards, teal-tint category tile, 15px grievance, more air. (4) **Inline `TN-` code on single-ticket issues only** — a cluster has many codes so one would mislead; its report badge stands in. (5) **Compact counter chips** replace the big stat grid; **one merged filter row** (status pills · divider · category pills) replaces the two stacked systems. (6) **List partitions** into active workload + a demoted "Resolved & closed · N" section so the done pile stops competing with work that needs action. Verified live: rails tally 3 gold / 15 teal / 8 grey; single-ticket TN codes show, clusters don't; tsc + lint + `next build` clean; 375px & 1280px. Chosen via HTML mockups (the `/design-shotgun` AI-image path is blocked — no OpenAI key on this machine — so directions were hand-coded in the real tokens); user picked "A-layout + B-rail + Elevated finish". Design boards live in `~/.gstack/projects/NammaMLA/designs/dashboard-reorg-20260813/`.
**Dashboard dark/light redesign (14 Aug 2026) — shipped to main (PR #8, merge `b5da0fc`) + auto-deploying to prod.** From a `/frontend-design` pass against a user-supplied dark reference image; direction chosen "refined civic/institutional." Adapts the reference's *shell* while keeping every settled decision (teal+gold reserved for severity/status, private-by-default, one honest screen, grievance-loud rows). Verified in-browser dark + light at 1280px & 375px; tsc + eslint + `next build` clean. Two new commits: `f1d594c` (redesign) + `6d44cbc` (mobile layer). Changes:
  1. **Dual-theme token system** (`globals.css`): dark is the base `:root` (the pitch hero); light overrides under `[data-theme="light"]`. A no-flash `<head>` script in `layout.tsx` stamps `data-theme` before paint. **Default = dark.** Toggle = `theme-toggle.tsx` (client), persists to `localStorage['nm-theme']`; which icon shows is pure CSS off `data-theme` (no React state → no hydration mismatch). Choice is per-browser.
  2. **New type system** retiring the un-owned Geist default: **Fraunces** (display — title, big numbers), **Public Sans** (civic body face), **Noto Sans Tamil** (bilingual labels — Geist/Public Sans have no Tamil glyphs), Geist Mono (TN codes). All via `next/font`.
  3. **Slim HONEST sidebar** (`sidebar.tsx`): brand mark + Dashboard (active). Reports/Insights are visibly-disabled "Soon" markers, **never fake routes** — the product is deliberately one screen (no tenancy, scorecards NOT built), so nothing an MLA can dead-click. Content extracted to `SidebarContent` shared by desktop `<aside>` and the mobile drawer.
  4. **Mobile layer** (`mobile-nav.tsx`, client): under `lg` the rail collapses to a hamburger in the header that opens the same content as a slide-in drawer (backdrop `bg-black/70`, Esc-to-close, closes on nav tap, body-scroll locked).
  5. **Elevated stat cards** (`issues-board.tsx`): icon tile + big number + meter + "% of total". **Solid gradient icon tiles with bold white filled glyphs + coloured glow** (the reference look) — blue/teal/violet/red. These four accent hues live ONLY on the summary tiles. Received / In progress double as one-click filters.
  6. **Full-colour category tiles** (`issue-card.tsx`, user's explicit call, overriding the monochrome recommendation): per-category `--cat-*` hues on the icon tile as a triage scanning aid. The **severity rail stays teal/gold/grey** so category colour never competes with it; done rows drop the tile to neutral so the resolved pile recedes.
  7. Grievance-loud row hierarchy preserved; new **"All caught up"** empty state (a previously-flagged follow-up). Cut from the reference: the fake 6-item nav, the public "Better City" slogan card, and pagination.
  - Reference elements deliberately re-mapped/dropped to stay compliant are logged in PR #8's body. Open follow-ups: whether default should follow OS instead of dark; the mobile drawer has no swipe-to-close gesture.

  - **NOT YET DONE — prod reseed.** The `seed.ts` change (realistic English grievance summaries per category, replacing the `"water issue in ward_1"` placeholder) only affects FUTURE seeds. The live dashboard shows the new LAYOUT but still the OLD placeholder summaries until `cd web && npm run reset && npm run seed` runs against the shared Supabase DB — which WIPES all tickets/issues/citizens including the real TN-2833/2834 (Path B end-to-end proof). Held deliberately; needs explicit go-ahead. Reference-code counter is preserved across reset (codes never reused).

**Phase 7 (photo attachments + staff canned replies) shipped & merged to main (PR #6), deployed green (13 Aug 2026).** Same offline-testable env-gate pattern. (1) **Supabase Storage wired** — new `web/src/lib/storage.ts` uploads via the Storage REST API (no `@supabase/supabase-js` dep), gated by `storageLive()` like `whatsappLive()`. `media.ts` generalised to `fetchAndStoreMedia(kind)` for audio + images; **this retired the audio `meta://`/`stub://` placeholder** — real voice playback now works in prod. (2) **Photos** — webhook parses `image` messages; a captioned photo is a categorised grievance, a **bare photo → needs-review "Other"** ticket, a **photo follow-up attaches** to the open ticket. New `ticket_attachments` table (migration `0002`), append-only 1-to-many. Photo attach is best-effort (try/catch) so a Meta download hiccup never aborts the ticket or skips dedup. Dashboard renders thumbnails (http URLs) or a placeholder chip. (3) **Canned one-tap replies** — three FIXED Tamil templates (`reply_acknowledged` / `reply_need_location` / `reply_forwarded_dept`) + `sendCannedReply` action, per-ticket REPLY row. **No free text ever reaches a citizen** — deliberate: keeps the Karthik one-tap ethos and the fixed-template rule, sidesteps Meta's 24h window. Decision rationale: free-text helpdesk was rejected because Karthik is unvalidated; canned replies teach us which replies staff actually reach for before committing to a chat inbox.
- **Live infra added (13 Aug 2026):** Supabase Storage bucket **`citizen-media`** created **PUBLIC** in project `namma-mla-prototype` (ref `jwugtoqvjuqpreqmilqk`). Railway env added + deployed: `SUPABASE_URL=https://jwugtoqvjuqpreqmilqk.supabase.co`, `SUPABASE_MEDIA_BUCKET=citizen-media`, `SUPABASE_SERVICE_ROLE_KEY` (legacy service_role key). **Public-bucket privacy note:** citizen photos/voice are readable via unguessable URL (object path embeds the Meta media id; TN code in the path IS guessable). Fine for prototype/fake data — **before real citizens, switch to a PRIVATE bucket + signed URLs** (a code change in `storage.ts`, currently builds `/object/public/` URLs).

**Test harness stood up (14 Aug 2026) — first automated tests in the repo.** Vitest added (`npm test` = `vitest run`, `npm run test:watch`; config `web/vitest.config.mts` with the `@/` alias). 44 unit tests over the pure intake logic, in `web/src/lib/__tests__/`: `safety` (emergency/non-grievance/grievance classification, incl. emergency-wins and greeting-then-grievance), `categorize` (8-category mapping, water-before-drainage, urgency), `reference-code` (`parseReferenceCode` — the status-check-by-forward parser: TN marker required, forwarded-text extraction, padding), and `reference` (label fallbacks, `ageInDays`). All green; `tsc --noEmit` + lint clean. **DB integration tests added for `dedup.ts`** (14 tests, `dedup.integration.test.ts`) running against a **hermetic in-memory Postgres** via **PGlite** (`@electric-sql/pglite`, devDep) + the repo's real `drizzle/` migrations — helper `src/lib/__tests__/helpers/test-db.ts` (`makeTestDb()` = fresh PGlite per test; tests `vi.mock("@/db")` to inject it, never the shared live Supabase). Covers the fold: match/adopt-Issue/bump-count/drop-singleton, adopt parent status, no-match cases (category, ward, resolved, 30-day window, missing ticket), NULL-ward branching (null↔null folds, null↮warded doesn't), biggest-then-oldest candidate choice, urgency recompute. `dedup.ts` behaves exactly as documented — no bugs found. **DB integration tests added for `status.ts`** (10 tests, `status.integration.test.ts`, same PGlite + `vi.mock("@/db")` pattern): `applyIssueStatus` propagation (Issue + all linked tickets move, one append-only StatusEvent, `changedBy` staff/system), the auto-update **fan-out** (every linked citizen gets one `status_update` outbound row — asserted against the real offline `sendText` DB write, no WhatsApp mock needed), the **one-per-ticket-per-hour rate limit** (two changes within the hour → one message; a message older than the window → sends again), no-op on re-tapping the same non-closed status, unknown-status rejection, `closed_no_action` reason validation (missing/bogus rejected, valid stamped on Issue + tickets + message sent), and the missing-Issue throw. No bugs found. **DB integration tests added for the intake orchestrator** (17 tests, `intake.integration.test.ts`, same PGlite + `vi.mock("@/db")` pattern; every seam — ASR, media, dedup, sendText — runs its offline path with no env). `handleInbound` covered across all outcome branches: text grievance (ticket + Issue + first StatusEvent + confirmation, greeting NOT ticket-logged), **dedup fold through the real pipeline** (second same-category+ward report folds, singleton Issue collapses, count→2), status-check-by-forward (known code → status_replied + no ticket; unknown → status_not_found), follow-up attach vs resolved→new-ticket, unsupported-media refusal, text emergency (→ services, no ticket), non-grievance nudge (+ `lastNoticeAt` recorded), **demo gate** (`vi.stubEnv("DEMO_ALLOWLIST")` — non-allowlisted refused, allowlisted passes), voice (simulated transcript categorised, low-confidence → needs_review, >120s → truncated+needs_review, no-hint → conf 0 needs_review, `stub://audio/` URL offline), and image (bare → Other needs_review, captioned → categorised). No bugs found. The whole citizen loop (`safety`, `categorize`, `reference-code`, `reference`, `dedup`, `status`, `intake`) is now under test; **85 tests total.**

**DB integration tests added for the staff server actions** (18 tests, `actions.integration.test.ts`) — the riskiest surfaces per the settled decisions (a bad **merge** sends someone else's updates to the wrong citizen; **split** is its safety net). Same PGlite pattern; three non-DB seams mocked — `next/cache` (`revalidatePath` no-op), `@/lib/auth` (toggleable `isAuthed` to test the auth guard), offline `sendText` persists outbound rows. Covered: `mergeIssues` (move secondary's tickets onto primary, adopt status, recount, delete secondary, urgency = either-urgent, self-merge rejected, missing-issue throw, unauth throw), `splitTicket` (pull ticket into a fresh Issue + first StatusEvent, recompute parent, delete parent when emptied, urgency-down recompute, missing-ticket throw), `correctTranscript` (sets transcript/edited/clears needs_review, **never touches `audio_url`**, empty rejected), `sendCannedReply` (fixed reply logged under its template key, unknown key rejected, missing ticket), `setIssueStatus` wrapper (delegates + auth guard), `mergeCandidates` (same-category any-ward, excludes self, empty for missing source). No bugs found. **103 tests total**; the full citizen loop + all staff mutations are now covered.

**CI shipped (14 Aug 2026) — `.github/workflows/ci.yml`, green on main.** Runs on every push to `main` and every PR: install → `npm run lint` → `next typegen` → `tsc --noEmit` → `npm test`. Node 22 (matches Railway), job runs in `web/`; tests use PGlite in-process so **no DB service or secrets** are needed. Two non-obvious things it had to work around, both commented in the workflow: (1) **install uses `npm install`, NOT `npm ci`** — the lockfile is generated on macOS, where npm mis-flags 26 nested `@esbuild/*` platform binaries (under `vitest`) as non-optional, so `npm ci` hard-fails on the Linux runner with `EBADPLATFORM` (tries to install the AIX binary); `npm install` re-applies os/cpu filtering and prunes them. This recurs on any Mac-side lockfile regen — **if you switch back to `npm ci`, expect it to break** until the lockfile is regenerated on Linux. (2) **`next typegen` runs before `tsc`** — Next 16 auto-generates global route types (`LayoutProps`/`PageProps`) into `.next/types`, which only exist after a build; local `tsc` passed only because of a stale `.next/`. `next typegen` produces them without a full build (no DB). The lockfile was also regenerated from scratch (`f164c6d`) after an earlier `--package-lock-only` run left it out of sync; actions pinned at `@v5`. **Finding surfaced by the tests — FIXED:** the urgency matcher keyed on the noun stem `ஆபத்து`, so the everyday inflected adjective `ஆபத்தான` ("dangerous …") was missed and scored `normal`. Fixed TDD prove-it style (flip test to RED, then GREEN) by shortening the stem to `ஆபத்` in `categorize.ts` — now catches noun + adjective + `ஆபத்தில்` etc., no false positives (every `ஆபத்`-prefixed word is danger-related), and urgency stays staff-overridable. Note: `@/db` throws + opens a postgres connection on import, so `reference-code.test.ts` `vi.mock`s it — any future unit test of a db-importing module must do the same or the logic must be split from its I/O.

Notes to carry forward:
- **`DASHBOARD_PASSCODE` is still `changeme`** (the default placeholder) on the **published, publicly reachable** Railway app. Fine for a controlled demo, but change it to something non-obvious in Railway before showing anyone outside your control (auto-redeploys). Login: `…/login`, one passcode field, no username.
- **Audio placeholder RESOLVED (Phase 7, 13 Aug 2026).** Supabase Storage is now wired (`storage.ts` + `citizen-media` bucket), so a live voice note uploads and plays back for real. Seed data still uses `seed://` (a placeholder chip), and offline/simulator intake still uses `stub://` (no bucket), but real live intake now stores an http(s) object URL that the dashboard `<audio>`/`<img>` render directly.
- **Phase 3 live-wiring TODO** (all gated on infra not yet in place): register the Meta number + webhook URL (Railway), add the Sarvam key, wire Supabase Storage for audio, and trim voice to 120s from the downloaded bytes.
- **Sarvam confidence threshold is a guess (0.6).** Calibrate on ~30 real Tamil samples before the Phase 5 demo rehearsal.
- **Categoriser** is an offline keyword matcher; a message with both drainage and water words tags water first (PRD: pick one, staff override). The LLM classifier replaces it behind the same signature.
- **Manual merge candidate list is same-category (any ward)** — a staff judgement. Phase 4's *automatic* dedup stays category+ward.
- **Auto-dedup needs a ward to fold across a warded cluster.** Live intake creates ward-less tickets (no ward auto-detection — out of scope), so warded auto-dedup only fires once a ward is known (staff assignment, or a future ward step). Null-ward tickets still dedup against each other. The demo drives warded dedup via the simulator setting a ward on the inbound.
- **Changing a big cluster's status fans out to every linked citizen** (42→43 for the water cluster). Correct, but heavy; the per-ticket hourly rate limit stops repeat spam. Merge/split stay silent — a citizen is never told they were merged.
- **Before any live demo, set `DEMO_ALLOWLIST`** (comma-separated E.164) to your presenter/test numbers, or the demo gate is OFF and every sender creates a ticket. With it set, only those numbers create tickets; everyone else is refused to 1100. Verify this first thing in a live rehearsal.
- **Stranger emergency by VOICE** from a non-allowlisted number is refused at the demo gate (→1100) before ASR, so it doesn't reach the 108/112 emergency router. Text emergencies route to 108/112 for everyone. Acceptable for a non-public demo number; revisit if the number ever goes truly public.
- **Emergency + non-grievance are keyword matchers** (`src/lib/safety.ts`), conservative by design (a false "non-grievance" would drop a real complaint). Calibrate the emergency word list alongside the ~30 Sarvam samples; the LLM classifier can replace both behind the same signatures.
- **Status check must be a FORWARD, never a re-type** (staffer-role-play finding, 11 Aug 2026). Lakshmi sent a voice note *because she doesn't type* — asking her to type "TN-2451" back reintroduces the literacy barrier and a wrong digit yields "not found" → she comes to the counter anyway. Fix applied: the `confirmation()` template now says "forward this message back" (the parser already reads the code out of forwarded text). **Demo must show the forward gesture, not typing.** Open question for the real staffer interview: how much does auto-updates + forward-to-check actually cut counter walk-ins for truly-alone elderly users (vs. those with a younger relative to help)?
- Live merge/split were verified by build + logic parity with the (live-verified) status action, not clicked through end-to-end. Do one manual click-through before demo rehearsal.

---

## Why this exists (the actual problem)

Citizens hand paper petitions to MLA offices and get **no receipt** — no number, no copy, no proof. With no receipt there's no way to follow up except returning in person, which costs a day's wages, so most people just abandon the complaint. Meanwhile the office handles the same broken road twenty times because it can't see the reports are identical.

The product does **not** make government act faster. It makes requests legible, trackable, and countable. Don't let scope creep past that.

---

## Settled decisions — do not re-open without a reason

| Decision | Rationale |
|---|---|
| **WhatsApp is the client. No citizen mobile app.** | Already on every phone. App install is a hard stop for the target user. |
| **Voice-first, Tamil-first.** | Target user reads Tamil slowly and doesn't write it comfortably. |
| **Web dashboard for staff — not a Google Sheet, not a WhatsApp group.** | A group can't show status or merge. A Sheet can't reliably trigger status messages, has no access control, and one bad sort destroys the data. |
| **Ticket and Issue are SEPARATE entities.** | Citizens own Tickets (their ID, their updates). Staff work Issues (the merged problem). Collapse them and merge/split becomes impossible to undo. This is the core of the data model. |
| **Never tell a citizen their complaint was merged.** | From their side nothing changes. Merging is a staff-side optimisation only. |
| **No LLM-generated text is ever sent to a citizen.** | Four fixed Tamil templates with ID and status substituted in. Generation risk isn't worth it. |
| **Never auto-reply with the ASR transcript** ("you said: X"). | Tamil ASR is wrong often enough that this destroys trust. Confirm receipt, not comprehension. |
| **Audio is never deleted**, even after transcript correction. | Transcript is derived data. The recording is the record. |
| **Manual split must exist from day one.** | Merge is the riskiest feature — a bad merge sends someone else's updates to the wrong person. |
| **Emergency routing is MVP, not v2.** | If someone reports a medical or violence emergency, the reply points to emergency services. A grievance bot must never be the only thing between someone and help. |
| **No auto-filing into government portals (1100, district portals).** | No public API, CAPTCHAs, brittle. A human files. Frame as a feature — the office keeps control. |
| **One constituency. No tenancy.** | Don't build multi-tenant abstractions. |
| **Scales later to councillors + panchayat leaders, but not now.** | Bigger market (tens of thousands vs 234 MLAs). Prototype stays a single focused MLA demo; only "naming hygiene" now — neutral terms ("office"/"representative"), categories/wards as data. No tenancy or role system until pilots justify it. |
| **8 categories + 4 wards frozen (as data).** | Categories: Water, Electricity, Roads, Drainage/Sanitation, Ration/PDS, Pension/Welfare, Certificates/Patta, Other. Wards are neutral demo placeholders (Gandhi/Kaveri/Thendral/Meenakshi Nagar), swappable when a real constituency is chosen. |
| **Nothing public-facing.** | No published stats, no citizen-visible aggregates. Nothing an opponent can screenshot. |

---

## Explicitly NOT building (resist these)

- MLA performance scorecards, attendance data, MLACDS fund tracking — different product, opposite politics, real defamation exposure
- IVR / phone line — real need, genuinely hard, wrong order
- Scheme eligibility checker, misinformation checker — later
- Photo attachments — v2
- English-first anything

---

## Political framing (matters more than the code)

The pitch to an MLA is **"your office is drowning in paper and gets no credit for work it already does."**

It is **not** "transparency" or "accountability." Never use those words with an MLA. Their unspoken fear is *"will this create a public record of complaints I didn't solve?"* — which is why private-by-default is a product requirement, not a setting.

Brand colours are teal + gold, deliberately neutral — not DMK, AIADMK, or TVK palettes. Keep it that way.

Pricing is deliberately absent from all pitch material. Handled verbally.

---

## Personas (compressed)

**Lakshmi, 54, Ward 7** — domestic help, reads Tamil slowly, ₹7k Android, only uses WhatsApp and YouTube. Will hold the record button and talk. Will *not* install an app, fill a form, or type a paragraph. Kills the product for her: any reply she can't read, or silence.

**Karthik, 29, office staff** — handles petitions among four other jobs. One screen, one tap, thirty minutes a day. Kills it for him: duplicates, a visibly growing backlog, or anything creating a written record he'll be blamed for.

⚠️ **Karthik is unvalidated.** Nobody has interviewed an actual MLA office staffer. Every claim about office workflow is a hypothesis.

---

## Success metric

**Primary: is the designated staff member still opening the dashboard in week 12?** (≥10 of the final 14 days with at least one status change.)

Not volume — that can be inflated by promoting the number. Not closure rate — that depends on government departments nobody controls. Staff adoption is the only metric both genuinely caused by the product being good and fatal if it fails.

Guardrails: ≥300 tickets over 90 days · median time to first status change <48h · ≥40% resolved in 30 days · ≥90% merge precision · <30% ASR needs-review · ≥20% repeat filers.

**Prototype-stage success is binary: does an MLA agree to a pilot after seeing the demo.**

---

## Technical shape

**Stack decided (11 Aug 2026):**

- **App:** TypeScript / Next.js (App Router) in `web/`. Postgres via **Supabase** (free tier, ap-south-1/Mumbai). **Drizzle** ORM. Always-on hosting (Railway) planned.
- **WhatsApp:** **Meta WhatsApp Cloud API direct — no BSP.** Free API, first-class voice-media webhooks, self-hosted webhook. Sender is a **new dedicated number** on the Cloud API (bought for this; not a borrowed everyday number); needs a verifiable business behind it for Meta verification. Only the bot's number needs a Business/API account — citizens use plain WhatsApp.
- **Tamil ASR:** **Sarvam AI** (bake-off dropped). Confidence threshold to be calibrated on ~30 real samples before the demo; deferred, not blocking build.
- LLM for categorisation and duplicate matching — use a cheap fast model, not a frontier one; this is classification, not reasoning
- Web dashboard: single screen, shared passcode (prototype only — real auth before any real data)
- Store both audio and transcript; append-only StatusEvent log; separate OutboundMessage log

**Core entities:** Citizen · Ticket · Issue · StatusEvent · OutboundMessage. Full field list in the PRD.

**Status flow:** `received` → `in_progress` → `resolved`, plus `closed_no_action` (requires a reason from a fixed list).

**Ticket IDs:** `TN-` + 4 digits. Must be quotable over a phone call. Never reused, including after demo reset.

---

## Known risks

1. **Tamil ASR accuracy is the biggest technical unknown.** Dialect variation (Chennai, Kongu, Madurai, Nellai) and Tanglish code-mixing degrade it sharply. Plan for a `needs_review` path, not for it working cleanly.
2. **Wrong merges** send status updates about someone else's problem to a citizen. Split must work.
3. **Staff abandonment** is the most likely real-world failure and no software fixes it.
4. **The demo number receiving a real grievance.** Must refuse and redirect to CM Helpline 1100.
5. **Whose WhatsApp Business account?** ~~Resolved:~~ a new dedicated number registered on the Meta Cloud API. Still needs a verifiable business entity behind it for Meta verification (trusted contacts help supply this).
6. **Free-text ward field** will cause bad merges from spelling variants alone. A fixed ward list is needed.

---

## Open questions (blocking)

1. ~~Which ASR provider~~ — RESOLVED: Sarvam AI. (Threshold calibration on ~30 samples still pending, before demo.)
2. ~~Whose WhatsApp Business account~~ — RESOLVED: new dedicated number on Meta Cloud API direct. (Business entity for Meta verification still to confirm.)
3. Ward granularity — using 4 neutral placeholder wards for the demo; a real fixed list is still needed once a target constituency is chosen.
4. DPDP consent flow — undesigned; prototype uses fake data specifically to avoid this
5. Data ownership if the MLA later withdraws — needs to be agreed in writing before go-live
6. What "pauses during Model Code of Conduct" means operationally — intake stops? updates stop? everything?

**Highest-value next action:** talk to any MLA office staffer about how they actually handle petitions. Worth more than a week of building.

---

## Related files

- `Namma-MLA-Roadmap.md` — phased build roadmap; current status and Phase 0/1 decisions
- `Namma-MLA-PRD.md` — full requirements, data model, edge cases
- `web/` — the Next.js app (data model, seed/reset/verify scripts, README)
- `Namma-MLA-Pitch.pptx` — 11-slide pitch deck (BUILT, no pricing; teal+gold; speaker notes on every slide). Regenerate via `scratchpad/build_deck.js` (pptxgenjs).
- `Namma-MLA-Demo-Script.md` — Path A live-demo run-of-show (BUILT): 5 beats mapped to the deck.
- `web/scripts/demo.ts` — runnable paced demo driver (`npm run demo`; `-- --auto` to rehearse).
- `Namma-MLA-Staffer-Interview.md` — interview guide for the (still-unheld) real office-staffer conversation. Running the real interview is now the single highest-value next action.
