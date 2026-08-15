# Locality-on-Tap: register first, locate in one tap

> Status: idea / not yet built. Owner: Nirmal. Refined 15 Aug 2026.

## Problem Statement
How might we capture the one detail that makes a ticket actionable — the locality
the problem is in — without adding a single turn that pushes our voice-first,
low-literacy citizen back toward walking into the office?

## Background
Today the bot replies with the TN-#### acknowledgement instantly and the ticket
is created **ward-less** — live intake cannot auto-detect location. Staff then
assign the locality by hand, and Phase 7 shipped a `reply_need_location` canned
reply precisely because so many reports arrive too vague to act on. Separately,
`dedupTicket` is gated on **category + locality**, so ward-less live tickets only
ever fold into *other* ward-less ones — the auto-dedup and the Office Intelligence
locality breakdown are effectively dark for real traffic until a locality is known.

The original idea was "have the bot ask questions **before** registering." That
inverts the one thing (a receipt in <10s) that protects an anxious, voice-first
citizen. The refinement below keeps the instant receipt and adds exactly one tap.

## Terminology: locality, not "ward"
"Ward" is a **municipal / councillor** unit. An MLA constituency is divided into
localities (பகுதிகள்), not wards, so a citizen writing to an MLA's office should
never see the word "ward." This is the project's existing neutral-naming principle
(the product scales to councillors and panchayat leaders).

Decision: **the geography term is a role-dependent label on top of a fixed data
field.**
- The DB column, the dedup gate, and the schema keep keying on the internal
  identifier `ward` — it is just a stable key; renaming it buys nothing and risks
  a lot.
- The **citizen-facing prompt** and the **dashboard column header** read from a
  single "locality term" set per deployment:
  - MLA deployment → **"பகுதி / Locality"**
  - Councillor deployment → **"வார்டு / Ward"**
  - Panchayat → **"ஊராட்சி பகுதி"**, etc.
- The 4 placeholders (Gandhi Nagar, Kaveri Nagar, Thendral Nagar, Meenakshi
  Nagar) are already localities — the data does not move; only the framing word
  changes.
- Prototype is single-deployment (no tenancy yet), so for now **hardcode the
  MLA-appropriate wording**; when role/tenancy arrives this becomes one config
  value (`ward | locality | panchayat`).

## Recommended Direction (mechanic LOCKED 15 Aug 2026)
Keep the instant TN-#### acknowledgement exactly as-is (receipt in <10s is
load-bearing for an anxious user). Fill the locality gap with a **gazetteer
auto-match first, type-to-filter fallback** — NOT a tap-menu of localities.

**Why not a tap-menu:** a real constituency has ~130+ localities (see
[[uthiramerur-locality-dataset]] — 130 for Uthiramerur AC-036), and a WhatsApp
interactive **list message caps at 10 rows**. A two-level tap-picker tops out at
10×10 = 100 and still makes the citizen think in "zones," which people don't —
they think in village names. So the menu approach doesn't scale and isn't how the
user reasons.

**Primary — auto-detect from what she already said.** The citizen almost always
names her village in the voice note / text ("Kolivakkam-la thanni prachanai").
Match the message text / ASR transcript against the locality list held as a
server-side **fuzzy gazetteer** (English + Tamil names + common misspellings).
In the common case the locality is filled the moment she speaks — zero taps, zero
typing, no literacy barrier, no row cap. This is the "recognize, don't ask" move.

**Fallback — only when no village is detected:** citizen types the first 2–3 Tamil
letters → we reply with a ≤10-name tap list to choose from. Plus a
**"தெரியல / Not sure" → staff-assign** escape (the zero-regression path that
matches today's behaviour).

The locality is best-effort enrichment, never blocking: no match + no answer → the
ticket stands locality-less exactly as today; staff assign it. A filled locality
retroactively lets `dedupTicket` fold the ticket into the right cluster and
populates the Office Intelligence locality breakdown.

**Zones are NOT on the picker's critical path** under this design — the 12-zone
booth-sequence draft (`Uthiramerur_Localities_Zoned.xlsx`) is kept only for
grouping the *dashboard / staff* view, not for a citizen drill-down.

### Why this over the alternatives
- **vs. pre-register Q&A for text senders** — breaks the <10s receipt for text
  users, needs a stateful multi-turn engine, and excludes the voice-first user
  who needs help most.
- **vs. no questions + warmer copy** — doesn't reliably close the locality gap;
  only works when the citizen happened to say the place already.

### Which locality — problem vs residence
For routing, the **problem's** locality matters more than where the citizen lives
(a broken streetlight may be on a road they pass, not their street). Recommended
prompt is problem-location:
**"இந்தப் பிரச்சினை எந்தப் பகுதியில்? / Which locality is this problem in?"**
Fallback, if we want it tied to the person: **"நீங்கள் வசிக்கும் பகுதி எது? /
Which locality do you live in?"** Either way, "பகுதி" replaces "ward" everywhere
a citizen sees it.

## Key Assumptions to Validate
- [ ] Citizens actually tap the list (vs ignore it) — test with the 5 allow-listed
      demo recipients; measure tap rate.
- [ ] Users recognize and tap their *own* locality despite low literacy — watch a
      real Lakshmi-proxy do it; don't assume.
- [ ] The interactive reply lands as a parseable `list_reply` webhook and can be
      matched back to the just-created ticket — spike the Meta payload first.

## MVP Scope
**In:** send the locality tap-list after `confirmation()` when the locality is
`null`; parse `interactive.list_reply`; set the locality on ticket + issue;
re-run `dedupTicket`; a fixed "பதிவு புதுப்பிக்கப்பட்டது / location noted" reply.
Fixed 4 localities + "Not sure". Ask once, then stay quiet (mirror the
`noticeOncePerHour` ethos). Citizen-facing label = "பகுதி / Locality"; dashboard
column header reads from the same locality-term setting.

**Out:** category / name / severity questions; any typed or voice answer;
blocking registration on the answer; re-asking.

## Not Doing (and Why)
- **Typed answers** — reintroduces the exact literacy barrier the forward-not-type
  finding fought.
- **Asking before registering** — delays the <10s receipt that protects an anxious
  citizen.
- **Multi-question gauntlet (name / category / severity)** — derivable or
  low-value; pure friction.
- **Slowing the ack to feel "less abrupt"** — the instant ack *is* the
  reassurance; warmth belongs in the follow-up.
- **Renaming the internal `ward` field** — it is a stable key; only the label
  changes.
- **Locality nesting / GPS for large constituencies** — the prototype has 4
  localities; punt until real scale.

## Open Questions
- At 20–40 real localities, a flat list breaks (WhatsApp's 10-row cap) —
  nested-by-zone list, GPS location-share, or place-name fuzzy match?
- If ignored, re-ask once later or stay silent? (Lean: ask once, then quiet.)
- Does a "Not sure" tap warrant a different staff flag than a never-answered
  locality?
- Problem-location vs residence wording — lock one before building.
