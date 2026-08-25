# Product Rename — "Namma MLA" → **Sevi (செவி)**

## Problem Statement
How might we name the bot so one product credibly serves **every tier of local governance** — a panchayat that *executes* work, a councillor, an MLA who only *forwards* — without the name boxing it into a single office (and without colliding with the government's own bots)?

## Recommended Direction
**Rename the product to `Sevi` (செவி — Tamil for "ear" / "the one who listens").**

"MLA" was always the wrong half of the old name: it named an *office* when the product is really about the *citizen being heard*. `Sevi` fixes that at the root. It names what the tool **does** — it listens — which is:
- **Office-agnostic by construction.** An "ear" belongs to no MLA, panchayat, or ward. The same brand scales across every tier with zero rework (the codebase already uses neutral, non-tenant naming, so this is a brand-string swap, not an architecture change).
- **On-theme for a voice-first grievance bot.** The product's whole differentiator is that a citizen *speaks* a grievance in Tamil and is understood (Gemini ASR + LLM intake). "The ear" names that promise literally.
- **Distinctive and collision-free.** It deliberately steps outside the crowded civic-bot naming trope (see market note below), so it can't be confused with the state's own tools.

### Market context (why not the obvious names)
Every major Indian civic WhatsApp bot uses the same formula — *[our/warm word] + [companion]*, in the regional language — and **none put "AI" in the name** despite all being AI-powered:

| Bot | Tier | Meaning |
|---|---|---|
| **Namma Arasu** | **Tamil Nadu (official)** | "our government" — files grievances, routes to departments, status updates. **Directly adjacent; "Namma" is now a collision.** |
| **Mana Mitra** | Andhra | "our friend" |
| **Ama Sathi** | Odisha | "our companion" |

Two decisions fell out of this:
1. **Dropped "Namma"** — it sits one word away from Tamil Nadu's *official* grievance bot **Namma Arasu**. Kept it and we'd read as a clone.
2. **Dropped the "AI" suffix** — the category proves AI belongs in the *pitch*, not the consumer name. To a frustrated citizen on WhatsApp, "AI" is redundant (they know it's a bot) and slightly cold. The AI story is carried in the **tagline/positioning**, where it does real work for the office/investor audience.

### Naming lockup
- **Wordmark (citizen-facing):** **Sevi** · **செவி**
- **Positioning line (pitch / dashboard footer):** *"Sevi — the AI that listens."* (or *"AI-powered civic voice, on WhatsApp."*)
- The name references AI **only** through the tagline, never in the wordmark.

## Key Assumptions to Validate
- [ ] **"Sevi" reads as "ear/listener," not as a stray syllable, to ordinary Tamil speakers.** Test: say it to 3–5 non-technical Tamil speakers, ask what it evokes. (செவி is literary/standard Tamil; confirm it's not too formal for a village audience — colloquial is usually காது `kaadhu`.)
- [ ] **No unwanted collision.** Test: search WhatsApp/Play Store/web for "Sevi" civic/app usage; confirm it's ownable.
- [ ] **The tagline carries the AI story well enough for the pitch** without the name. Test: show the lockup to a pitch-audience proxy (someone who'd fund/adopt it).

## MVP Scope (the rename itself)
Brand-string swap only. **No schema, no query, no migration.** Surfaces to change (grounded in the code):

**Ship now (user-visible):**
- `web/src/app/layout.tsx:29` — `title: "Namma MLA — Office dashboard"` → Sevi
- `web/src/components/sidebar.tsx:44` — sidebar wordmark "Namma MLA" → Sevi
- `web/src/app/privacy/page.tsx` — 4 refs (title, description, header, body copy) → Sevi
- Pitch deck `Namma-MLA-Pitch.pptx` — retitle (also still teal+gold; re-skin tracked separately)

**Follow-up (docs / non-visible, low urgency):**
- Repo docs: `Namma-MLA-PRD.md`, `Namma-MLA-Roadmap.md`, `Namma-MLA-Demo-Script.md`, `Namma-MLA-Staffer-Interview.md`, `web/README.md`, testing/ideas docs — retitle at leisure.
- `web/scripts/demo.ts` — seed/label strings.

## Not Doing (and Why)
- **Not changing `COOKIE_NAME = "namma_staff"` (`web/src/lib/auth.ts:7`)** — it's internal, not user-visible, and renaming it logs every staff session out. Leave it; rename only if we ever do a broader internal cleanup.
- **Not renaming the git repo / `package.json`** — `package.json` name is already the neutral `"web"`; the repo folder name is cosmetic and touching it risks path breakage for no user benefit.
- **Not baking "AI" into the wordmark** — the market shows it's noise to the citizen; it lives in the tagline for the pitch audience instead.
- **Not changing what the bot does per tier** — owner-confirmed this is *name only*. Same bot, same features, whether an MLA forwards or a local body executes; only the login office differs.
- **Not touching the DB, tickets, or TN counter** — pure branding; the TN-#### scheme and all data are untouched.

## Open Questions
- **செவி (literary) vs. a warmer colloquial spelling in the wordmark?** Confirm the standard "Sevi/செவி" reads right, or whether a softer rendering suits a village audience better.
- **Final tagline wording** — "the AI that listens" vs. "your voice, heard" vs. a bilingual line. Decide before the deck re-skin.
- **English transliteration lock** — "Sevi" (recommended) vs. "Sevvi"/"Sewi"; pick one and use it everywhere.
