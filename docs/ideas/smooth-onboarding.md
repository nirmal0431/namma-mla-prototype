# Smooth Ticket Onboarding

> Refinement of the locality-first intake for the **brand-new, unlocatable citizen** — the one real friction point left after locality-first ticketing shipped. Chosen via `/idea-refine`, 18 Aug 2026.

## Problem Statement
How might we make a first-timer's opening exchange feel like *one confident "got it,"* — not a two-part form that withholds their tracking number — while still never minting a locality-less ticket?

## The roughness (what a brand-new, unlocatable citizen gets today)
1. They send `"தண்ணீர் வரலை"`.
2. **Bubble 1** — `greeting()`: "this is the office's grievance line…"
3. **Bubble 2** — `localityAskFirst()`: "we got your complaint. which area? say/type your village."
4. They must now produce a **bare village name** — a proper noun, the hardest thing to get right by voice/typing.
5. Only *then* is the TN minted.

So the user we most need to convert is the *only* user who gets two stacked bubbles, **no tracking number**, gated behind the toughest possible input. The two big hurts (withheld TN, hardest-question) compound.

## Recommended Direction — ship A + B, hold C
- **A · Prevent the second question + merge the bubbles.** Reword `greeting()` to prime *problem + area together* (so `matchLocality` locates most first messages and the ask never fires). When the ask *is* needed, fold the greeting into it so a first-timer gets **one** coherent bubble, not two.
- **B · Make the ask tappable, not just spoken.** The first ask becomes a WhatsApp interactive list — top localities by booth count + an "my area isn't here" escape row — framed as **"tap OR say your village."** Taps are optional; voice stays primary (correct for this constituency, whose booth counts are flat and where people naturally *speak* their village). A tap on a real village mints instantly; the escape row (or any spoken/typed answer) flows through the existing match/filter path.
- **C · Reveal the TN instantly (reserve the code).** *Held for a rehearsal decision.* Restores the instant-receipt wow for first-timers but is the only option that brushes a settled decision (a reserved code that isn't yet a located ticket), so it needs an explicit call after we see the ack-then-number flow read aloud.

## Data reality that shaped B (honest note)
The gazetteer has **12 zones (> WhatsApp's 10-row cap)** and a **flat village booth distribution** — only Kancheepuram (30) and Uthiramerur (25) dominate; the rest are 4–7. So a zone tap-list won't fit, and a blind "top villages" list shows villages that mostly *aren't* the citizen's. B is therefore framed as *tap-or-speak* (never a forced menu): the big-village minority taps; everyone else speaks their village exactly as today. **No regression** for the majority; a shortcut for the few.

## Key Assumptions to Validate
- [ ] Priming "problem + area" raises the share of first messages that auto-locate — **test:** area-mention rate on the ~30-sample Tamil calibration.
- [ ] A tap-or-speak list doesn't confuse the voice-first user into tapping a *wrong* village — **test:** watch real first-timers in the pilot; misfile rate from taps.
- [ ] Deferring the TN genuinely weakens the pitch (the C question) — **test:** one rehearsal read of ack-then-number.

## MVP Scope
**In (A+B):**
- Reword `greeting()`; fold greeting into the first-contact locality ask (one bubble).
- First locality ask sent as an interactive list: `topLocalities(9)` + an `__other__` escape row; body invites tap OR voice.
- Escape-row tap → open voice/text ask, keep waiting. Village-row tap → mint (existing path). Spoken/typed answer → existing `matchLocality`/`filterLocalities`.
- No schema change. No new prod migration.

**Out:**
- C (reserve-and-reveal TN) — parked until rehearsal.
- Zone-level locating / two-level tap (cap + dedup precision).
- Changing anything for returning or instantly-located citizens — they stay instant.

## Not Doing (and Why)
- **Blind forced menu of villages** — flat distribution means it's mostly wrong options; would confuse Lakshmi. Tap is optional, voice primary.
- **Re-minting locality-less tickets instantly** — that just un-reverses the decision locality-first was built to make.
- **Nagging a citizen who doesn't answer** — the pending queue + staff locate already catches the tail.

## Open Questions
- **C at rehearsal:** does ack-without-number visibly dent the wow, or does "received, getting your number…" carry it?
- **Escape-row wording:** does "என் ஊர் இங்கே இல்லை" read clearly to a slow reader, or should it be an icon-led "வேறு ஊர்"?
