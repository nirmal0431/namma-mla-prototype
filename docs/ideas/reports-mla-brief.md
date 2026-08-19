# Reports — the dated MLA credit brief

_Status: chosen via /idea-refine (19 Aug 2026). Building the MVP._

## Problem Statement
How might we turn the reserved "Reports" nav slot into a **period-scoped, on-screen
account of what the office did in a given window** — a repeatable "here's your week"
brief for the MLA — without duplicating the live Insights screen or breaking the
private-by-default promise?

## Chosen answers (idea-refine)
- **Audience:** the MLA — a dated credit brief to show the boss.
- **Format:** on-screen dated view only — **no export/print/WhatsApp**. Keeps
  private-by-default fully intact (this was the sharpest fork; resolved cleanly).
- **Purpose:** operational (post-go-live) — a genuinely useful weekly artifact, not
  just demo polish. Optimise for accuracy and repeat use.

## Recommended Direction
A new **on-screen-only** route at `/reports` (activating the "Soon" stub into a real,
route-aware nav link). Where `/insights` answers _"how is the office doing, all-time,
right now,"_ `/reports` answers _"what did the office do in **this window**"_ — the
artifact the office walks the MLA through on a Monday.

It is **additive credit framing only** — every number is _work the office did in the
window_ (received, resolved, acted on, duplicates folded), led by a **deterministic
one-line summary** ("Between 11–17 Aug, your office heard 18 reports across 4
localities and resolved 5"). **No week-vs-week deltas** — a comparison that can go
negative would betray the credit-only ethos and make a slow week read as failure. A
fixed set of **period presets** (This week · Last week · This month · Last month)
covers the Monday-brief rhythm without a fiddly date picker. Reuses the Insights
tokens/components, the "Private · office only" chip, and has **no export/share control
anywhere**.

## Key Assumptions to Validate
- [ ] **`status_events` coverage is good enough for period scoping.** Query prod for
      the earliest `status_events.createdAt`; if older windows are empty, gate the
      resolved/acted numbers to "since events began" or footnote them. Go-forward
      windows are accurate because events now exist (post-A1).
- [ ] **Additive-only framing (no deltas) still feels like a "report."** Show a
      quiet-week render to a politically-minded reviewer — does "3 new this week" read
      as calm-competent or thin? If thin, add a _cumulative_ anchor line rather than a
      week-vs-week delta.
- [ ] **The office actually opens it weekly.** The real success signal (staff
      adoption). Test in pilot: is `/reports` opened ≥1×/week in the final 14 days?

## MVP Scope
**In:** `/reports` route (auth-gated like `/insights`); nav stub → real link (drop
"Soon"); period presets (This/Last week, This/Last month; default = This week,
Mon–Sun); deterministic summary header; per-window credit tiles (received, resolved,
acted on, duplicates folded) reusing `LedgerTile`; "This window's loudest" — top 2–3
localities + the single most-reported cluster in the window; quiet-window empty state;
"Private · office only" chip; dark/light + responsive; read-only over existing tables
→ **no migration**. New `getPeriodReport(range)` in `queries.ts`.
**Out:** everything in "Not Doing."

## Not Doing (and Why)
- **Export / PDF / WhatsApp-to-MLA** — explicit answer + the settled "nothing an
  opponent can screenshot"; a durable file reopens the whole privacy stance.
- **Week-vs-week deltas / trend charts** — a comparison that can go negative breaks
  the credit-only ethos and pulls in a charting dep; additive framing is the point.
- **Custom arbitrary date-range picker** — presets cover the weekly rhythm; add a
  custom range only if a real staffer asks.
- **LLM-written narrative** — a deterministic template is accurate, free, and can't
  hallucinate a number in front of the MLA; A1's summaries already live per-ticket.
- **Per-staffer productivity breakdown** — no per-staffer identity in the prototype,
  and it reads as surveillance, clashing with the "your office gets credit" pitch.

## Open Questions
- How far back do `status_events` actually exist on prod? (Decides whether "Last
  month" is trustworthy or needs a footnote.)
- Week boundary: Mon–Sun vs rolling 7 days? (MVP: **Mon–Sun**, TN convention.)
- One **cumulative anchor line** ("since we started") alongside the weekly numbers, or
  keep Reports strictly windowed and leave cumulative to Insights? (MVP: **strictly
  windowed**; revisit if the quiet-week render reads thin.)
