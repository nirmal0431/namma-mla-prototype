# CONTEXT.md — Namma MLA

> Read this before touching anything. It exists so a fresh session doesn't re-litigate settled decisions or drift from the point of the product.

**Last updated:** 10 August 2026
**Owner:** Nirmal Raj — Tamil Nadu, works in real estate + freelance digital marketing; runs a political consulting brand, Think Politically.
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

**Stack is not fully decided.** What's fixed:

- WhatsApp Business API via a BSP (AiSensy / Interakt / Gupshup — not decided)
- Tamil ASR provider **not decided** — Bhashini vs Sarvam vs Whisper. Bake-off needed on 30 real Tamil samples before building. This decision sets the confidence threshold, cost, and whether Tanglish works at all.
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
5. **Whose WhatsApp Business account?** Meta verification needs a registered business. Using a real-estate entity as the sender of civic grievance messages may not be defensible — unresolved.
6. **Free-text ward field** will cause bad merges from spelling variants alone. A fixed ward list is needed.

---

## Open questions (blocking)

1. Which ASR provider — bake-off not yet run
2. Whose WhatsApp Business account
3. Ward granularity — fixed list obtainable for the target constituency?
4. DPDP consent flow — undesigned; prototype uses fake data specifically to avoid this
5. Data ownership if the MLA later withdraws — needs to be agreed in writing before go-live
6. What "pauses during Model Code of Conduct" means operationally — intake stops? updates stop? everything?

**Highest-value next action:** talk to any MLA office staffer about how they actually handle petitions. Worth more than a week of building.

---

## Related files

- `Namma-MLA-PRD.md` — full requirements, data model, edge cases
- `Namma-MLA-Pitch.pptx` — 11-slide pitch deck (no pricing)
