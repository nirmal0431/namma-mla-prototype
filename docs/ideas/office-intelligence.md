# Office Intelligence — credit ledger + ward breakdown

_Status: SHIPPED to the working tree (not yet committed). Built 14 Aug 2026 via /idea-refine._

## Problem Statement
How might we make an MLA feel — in the demo — that this tool turns their office's
invisible, uncredited grievance work into a private, defensible tally, and shows
them exactly where the pressure sits, without ever creating the public record
they fear?

## Recommended Direction
One private, office-only screen at `/insights` (the previously-reserved "Insights"
nav slot, now a real route). It reads data already in the system — no new capture
path — and has two stacked parts:

1. **Credit ledger — "Work your office has done."** Four tiles: Reports received,
   Consolidated issues (+ duplicates folded), Acted on, Resolved. Plus two credit
   lines: "N reports the office didn't have to handle twice" and median time to
   first response. Everything is framed as work COMPLETED — there is deliberately
   no open-backlog number and no red anywhere.
2. **Ward breakdown — "Where the pressure is."** The 4 wards ranked by report
   volume, each with a proportional bar and its single loudest problem
   (e.g. _Gandhi Nagar · 50 reports · Water ×46_). This is the honest substitute
   for a geographic heat-map: we have ward data but no lat/long, so a real pin-map
   would be faked — the ward view delivers the "reported 46 times" beat truthfully.

Chosen over the other candidates because it is the only feature that directly
serves the sole near-term success condition (an MLA saying yes) while needing no
new data capture and no unvalidated assumption about staff workflow. Privacy is
structural and visible — a "Private · office only" chip, no share/export control
anywhere.

## Key Assumptions to Validate
- [ ] MLA reads "private tally" as safety, not hidden liability — watch the
      reaction in the first real demo; reframe if it lands as fear.
- [ ] Consolidation numbers impress more than raw volume — the seed must show a
      believably busy week (today's live data already shows 111→26, ×46 cluster).
- [ ] The credit framing (work done, never backlog) survives an MLA reading it
      adversarially — pressure-test the copy with a politically-minded reviewer.

## MVP Scope
IN (shipped):
- Read-only `/insights` behind the existing passcode; sidebar route-aware.
- Aggregates over existing data: reports, issues, duplicates folded, acted on,
  resolved, median first-response (event-log accurate, falls back to
  `statusChangedAt` when the log is empty), ward ranking + loudest issue, and an
  honest "not yet ward-tagged" footnote for ward-less live tickets.
- Teal + gold + category tokens only; dark/light; responsive; no new palette.

OUT (deliberately):
- Any public/shareable/export version.
- A rolling time-window selector or trend charts (single all-time view for now).
- A real geographic map (blocked on location capture we don't have).

## Not Doing (and Why)
- Location pin / ward-tagging capture — real-usage features, irrelevant to a
  controlled demo where the ward is simulator-driven. Post-pilot.
- Filing cover sheet for Karthik — blocked on the unheld staffer interview.
- Cluster geo-map — a consequence of location data we don't yet collect.
- Outbound broadcast — a different product; edges toward public-facing.

## Open Questions / Follow-ups
- The live prod DB has the OLD placeholder summaries ("water issue in ward_1") and
  zero `status_events`. A fresh `npm run seed` gives realistic summaries and an
  accurate event-log median — but wipes the real TN-2833/2834 Path B proof, so it
  stays gated on explicit go-ahead (same reseed already noted in CONTEXT.md).
- The single highest-value action is STILL the staffer interview. This feature
  sharpens the demo that earns the pilot; it does not replace the interview.
