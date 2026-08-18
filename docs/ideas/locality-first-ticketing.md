# Locality-First Ticketing

## Problem Statement
How might we ensure **every ticket is born with a location** — none ever created locality-less — without denying a voice-first citizen the receipt this whole product exists to give them?

## Recommended Direction
Reverse the shipped "register instantly, then ask" mechanic to **"know the location first, then mint the ticket"** — but achieve it by capturing locality **once per person, at first contact**, not by gating every grievance.

- **Returning citizen** (locality already known via the shipped reuse logic): ticket is minted **instantly, already located, every time.** Already true today — this covers the overwhelming majority of traffic once a person is known.
- **Brand-new citizen** (the only real gap): auto-match on their grievance runs first; if it locates them, ticket is instant. If it can't, their message is held as a **pending intake — not a ticket, no TN number** — we send an immediate acknowledgement ("got it — which area?"), ask locality by **voice or tap**, and **only on their answer do we create the ticket + TN, already located.**

Net effect: no locality-less ticket is ever created; the location step happens at most **once per person, up front**; and a returning citizen never waits.

## The one trade-off (named, not hidden)
Gating ticket creation on location means a brand-new citizen who *never* answers gets **no ticket** — which would reintroduce the founding problem ("complaint vanishes, no proof"). We defuse this by persisting the unanswered grievance as a **pending record** staff can see and locate later. Nothing is silently lost; it simply isn't a *ticket* until it has a location.

## Key Assumptions to Validate
- [ ] New citizens will complete the one-time location step before their first TN — **test:** pending→ticket conversion rate in a pilot; make the answer voice-or-tap so it's answerable by the Lakshmi persona.
- [ ] Sarvam ASR + fuzzy match resolves *bare village names* reliably (harder than grievance ASR — proper nouns, no context) — **test:** the already-pending ~30-sample Tamil calibration, scored on village names specifically.
- [ ] A first-time citizen accepts an instant *acknowledgement* now and their *TN number* a moment later — **test:** demo reactions + pilot.
- [ ] Staff will work a small "pending location" queue for the never-answered tail — **test:** the still-unheld staffer interview (Karthik is unvalidated).

## MVP Scope
**In:**
- Pending-intake storage (new lightweight table; migration 000N → remember the manual `npm run db:migrate` against prod rule).
- Intake change: brand-new + unlocatable grievance → create a pending record, send an immediate ack (no TN), ask locality (voice or tap).
- Location answer → resolve via gazetteer → create ticket + issue + TN (located) → full confirmation with TN + forward line → clear the pending record.
- Accept a **voice** answer (already transcribes) and reword the prompt to invite voice *or* tap.
- Dashboard: a small "Pending location" surface + staff one-tap locate→convert.
- Reuse-known-locality (shipped) keeps every returning citizen instant.

**Out:**
- Gating or delaying returning citizens — they stay instant.
- WhatsApp location-share / GPS (no lat/long in the gazetteer) and phone-number geo-inference (Indian mobile numbers aren't geographic).
- Automated re-asks / nagging the citizen who can't type.
- Free-text ward (settled: gazetteer ids only).
- Silently dropping an unanswered grievance (the pending record prevents this).

## Not Doing (and Why)
- **Block the grievance until location is typed** — reintroduces the literacy barrier for the exact voice-first user; voice-or-tap answers instead.
- **Show locality-less tickets flagged in the queue** — that IS a locality-less ticket, the thing you want gone; a pending record is kept *out* of the ticket space entirely.
- **Full tap-to-village picker** — WhatsApp lists cap at 10 rows; 12 zones / 130 villages can't be tapped in two levels. Auto-match + voice + guess-then-tap covers it.

## Open Questions
- **Demo staging:** pre-seed presenter numbers as known-locality so the demo shows the instant located path, and stage **one** new-citizen pending→located moment as the feature beat?
- **Instant-receipt wow:** does deferring the TN for first-time users weaken the pitch? The immediate ack ("received, getting your number…") likely preserves it — confirm in rehearsal.
- **Granularity:** ticket is located to a gazetteer village; is a coarser zone-level answer acceptable when the citizen only knows a landmark?
