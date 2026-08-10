# Namma MLA — Product Requirements Document

**Version:** 0.1 (prototype scope)
**Owner:** Nirmal Raj
**Status:** Pre-commitment. No MLA partner secured.
**Last updated:** 10 August 2026

---

## 0. Framing note — read this first

You answered "prototype before pitching." That single fact changes the product.

A grievance system with no office behind it is not a smaller version of the real thing — it is a different thing. If real citizens file real complaints and nobody acts, you have built a machine that manufactures disappointment and attaches an MLA's name to it.

**So the MVP defined here is a demonstrable prototype, not a live service.** It runs on a number you control, with seeded and self-generated data, shown to one person at a time in a meeting. Everything about going live is deferred to v2, gated on a signed office commitment.

This is not a hedge. It is the only version that is safe to build before you have a partner.

---

## 1. Problem statement — who hurts and why

**Primary sufferer: the citizen with a solvable local problem.**

A resident of [Constituency Name] has a broken water connection, a stalled patta correction, or a pension that stopped. The channels to report it exist — weekly grievance day, CM Helpline 1100, the district petition portal, the MLA's office. They fail in a specific way:

- The petition is handed over on paper and **no receipt comes back**. There is no number, no copy, no proof it was received.
- Because there is no receipt, there is **no way to follow up** except physically returning and asking again.
- Because following up requires travel and a lost day's wages, **many people simply stop**. The complaint is not resolved; it is abandoned.
- For non-literate and elderly citizens, the written petition is itself a barrier — they need a third party to write it, which introduces cost and distortion.

**Secondary sufferer: the MLA's office staff.**

The same office is buried under the same problem from the other side:

- Twenty people report one broken road. Staff handle it twenty times, because there is no way to see they are the same issue.
- Genuine urgent cases sit in the same undifferentiated pile as routine ones. Triage is by whoever shouted loudest that morning.
- The office has no record of its own throughput. It cannot answer "how many did we close last quarter" because nobody counted.

**Why now:** WhatsApp is already installed on effectively every phone in the constituency, voice notes require no literacy, and Tamil speech-to-text is finally good enough to be useful (not good enough to be trusted unsupervised — see §8).

**What this product does not fix:** it does not make the government act faster. It makes the request legible, trackable, and countable. Anyone promising more than that is selling something.

---

## 2. Target user + personas

**Primary user (volume):** adult residents of a single Tamil Nadu assembly constituency who have a local civic grievance. Skews rural and semi-urban, wide literacy range, Tamil-first, WhatsApp-native, low tolerance for anything requiring an app install or a login.

**Primary user (frequency):** one designated staff member in the MLA's office. This person is the entire supply side. If they stop opening the tool, the product is dead regardless of citizen demand.

### Persona A — Lakshmi, 54, Ward 7

Works as a domestic help. Reads Tamil slowly, does not write it comfortably. Has a ₹7,000 Android phone; WhatsApp and YouTube are the only apps she uses. Her street has had no water for three days. She has been to the office twice already this month about a ration card correction and has nothing to show for either visit.

- **Wants:** to tell someone about the water and know it registered.
- **Will not do:** install an app, fill a form, type a paragraph in Tamil, or create an account.
- **Will do:** hold the record button and talk for twenty seconds.
- **Kills the product for her:** any reply she cannot read, or silence after she sends the message.

### Persona B — Karthik, 29, office staff at the MLA's constituency office

Handles petitions alongside four other jobs. Competent with a smartphone, uses Google Sheets occasionally, has no patience for software that adds steps. He is measured informally on whether the MLA hears complaints from constituents, so his real incentive is "no surprises."

- **Wants:** to open one screen in the morning, see what is new and what is urgent, and mark things done.
- **Will not do:** learn a new interface with more than one screen, log in with a password he'll forget, or type long notes.
- **Will do:** tap a status button, thirty minutes a day, if the list is genuinely shorter than the paper pile.
- **Kills the product for him:** duplicate entries, a backlog that visibly grows, or anything that creates a written record of unresolved complaints he'll be blamed for.

> ⚠️ **Flag:** Persona B is assumed, not researched. You have not spoken to an actual MLA office staffer about their workflow. Every claim about Karthik is a hypothesis. Validate before building v2.

---

## 3. Goals and non-goals

### Goals

| # | Goal | How we know |
|---|---|---|
| G1 | A citizen can file a grievance by voice in Tamil with zero training | Naive test user completes a filing unaided |
| G2 | Every grievance produces a persistent, quotable reference number | 100% of tickets have an ID delivered back to sender |
| G3 | Duplicate reports of the same issue collapse into one item | Manual review of seeded duplicates confirms merge |
| G4 | Status changes reach the citizen without staff writing a message | Status update fires automatically on state change |
| G5 | The prototype is convincing enough in a live demo to win a 90-day pilot | An MLA says yes |

G5 is the actual goal of this build. G1–G4 exist to serve it.

### Non-goals (explicitly out of scope — do not build these)

- **Auto-filing into government systems** (1100, district portals). No public API, CAPTCHAs, brittle scraping, and it removes the office's control. A human files. This is a feature, not a limitation — say so in the pitch.
- **MLA performance scorecards, attendance data, fund tracking.** Different product, opposite politics, meaningful defamation exposure. Not now.
- **Any public-facing view.** No published statistics, no citizen-visible aggregate dashboard, nothing an opponent can screenshot.
- **Multi-constituency support.** One constituency. Do not build tenancy.
- **A citizen mobile app.** WhatsApp is the client.
- **IVR / phone line.** Real need, genuinely hard, wrong thing to build before product-market fit.
- **English-first anything.** Tamil is the default; English is the fallback.

---

## 4. User stories

**Citizen**

- As a resident who cannot write comfortably, I want to send a voice note in Tamil, so that I can report a problem without needing anyone's help.
- As a resident, I want a reference number sent straight back, so that I have proof my complaint exists.
- As a resident, I want to send my number and get the current status, so that I don't have to travel to the office to ask.
- As a resident, I want to be told in Tamil when something changes, so that I know the complaint is alive.
- As a resident whose issue is already reported by neighbours, I want my report to count toward the same issue, so that our street's problem looks as big as it actually is.

**Office staff**

- As office staff, I want one list of open items sorted by urgency, so that I can start with what matters.
- As office staff, I want twenty identical complaints shown as one row with a count, so that I handle the issue once.
- As office staff, I want to change a status in one tap, so that updating doesn't cost me more time than the paper did.
- As office staff, I want to see the original voice note and its transcript, so that I can check what the citizen actually said when the transcript looks wrong.

**MLA**

- As the MLA, I want to see what my constituency is complaining about by ward and by category, so that I know where to spend attention.
- As the MLA, I want the data private to my office by default, so that nothing gets published without my decision.

**Builder (you)**

- As the builder, I want to seed the system with realistic demo data, so that a live pitch shows a working constituency rather than an empty screen.
- As the builder, I want a demo reset command, so that I can run the same demo twice in one day.

---

## 5. Feature list — MVP / v2 / later

### MVP (the prototype you demo)

| Feature | Why it's in |
|---|---|
| WhatsApp intake: text + voice note | The entire product |
| Tamil/Tanglish ASR with editable transcript | You marked it must-have; also the demo's wow moment |
| Auto-categorisation into ~8 fixed categories | Makes the dashboard legible |
| Ticket ID generation + instant confirmation reply | You marked must-have |
| Duplicate detection and merge into a parent issue | You marked must-have; also the strongest pitch visual |
| Status check by replying with ticket ID | Cheap, closes the loop |
| Auto status-update message on state change | You marked must-have |
| Staff dashboard: single-screen list, tap to change status | The supply side |
| Seeded demo data (~60 tickets across wards) | Without this the demo is an empty table |
| Demo reset | You will need to run this twice |

### v2 (only after an office commits)

- Real citizen onboarding and consent flow (DPDP-compliant, Tamil notice)
- Photo attachments
- Ward auto-detection from location or asking the citizen
- Assignment to a named staff member
- SLA timers and overdue flagging
- Weekly digest to the MLA
- Export to Excel for the office's own records
- Basic audit log of who changed what

### Later

- IVR line for non-smartphone users
- Multi-constituency tenancy
- Scheme eligibility checker
- Misinformation checker
- Public transparency view (only if an MLA explicitly asks for it)
- Tamil dialect fine-tuning

---

## 6. Functional requirements per MVP feature

### 6.1 WhatsApp intake

- Accept inbound text and voice-note messages on one WhatsApp Business number.
- Reply to first-ever contact from a number with a short Tamil greeting explaining what the number does and asking them to describe their problem.
- Accept messages in Tamil script, Tanglish (Latin-script Tamil), and English.
- Ignore and do not process: images, video, documents, stickers, location pins. Reply once in Tamil saying only text and voice are supported. *(Photo support is v2 — do not silently drop them without a reply.)*
- Voice notes longer than 120 seconds: accept, transcribe the first 120 seconds, flag the ticket as `truncated` for staff review.
- One inbound message creates exactly one ticket. A follow-up message from the same number within 10 minutes attaches to the same ticket as an additional note rather than creating a new one.

> ⚠️ **Flag:** the 10-minute window is a guess. It needs tuning against real behaviour and cannot be validated in a prototype.

### 6.2 Tamil ASR

- Transcribe Tamil voice notes to Tamil text.
- Store both the original audio file and the transcript. Never discard the audio — the transcript is not authoritative.
- Attach a confidence score to each transcription.
- Below a confidence threshold, mark the ticket `needs_review` and surface it visually in the dashboard.
- The dashboard must let staff play the original audio and correct the transcript inline.
- Do not auto-reply with the transcript as confirmation of understanding ("you said: X"). At current Tamil accuracy this will regularly be wrong and will destroy trust in the demo. Confirm receipt, not comprehension.

> ⚠️ **Flag:** confidence threshold value is unspecified because it depends on which ASR provider you pick. Set empirically with 30 real Tamil samples before the demo.

### 6.3 Categorisation

- Classify each ticket into exactly one of a fixed list. Proposed: Water, Electricity, Roads, Drainage/Sanitation, Ration/PDS, Pension/Welfare, Certificates/Patta, Other.
- Assign urgency: Normal or Urgent. Urgent is triggered by explicit safety/health language in the complaint.
- Both category and urgency are staff-overridable in one tap.
- "Other" is not a failure state — expect 15–25% and do not tune it to zero.

> ⚠️ **Flag:** the category list is my proposal based on typical constituency grievances, not on data from a real office. Confirm with the office before v2.

### 6.4 Ticket ID and confirmation

- Generate a short, human-quotable ID. Format: `TN-` + 4 digits (e.g. `TN-2451`). Must be readable over a phone call and short enough to remember.
- Send confirmation within 10 seconds of receiving the message, before transcription completes if necessary.
- Confirmation is in Tamil, contains the ID, and states that they can send the ID back at any time to check status.
- IDs are never reused, including after a demo reset. *(Reset clears data, not the counter.)*

### 6.5 Duplicate detection and merge

- Compare each new ticket against open tickets in the same category and same ward from the last 30 days.
- On a match above the similarity threshold, attach the new ticket to the existing parent Issue and increment its report count.
- The citizen still receives their own unique ticket ID and their own status updates. **They must never be told their complaint was merged** — from their side nothing changes.
- Staff see one row per Issue with a report count, and can expand to see the constituent tickets.
- Staff can manually merge two Issues, and can split a wrongly-merged ticket back out.

> ⚠️ **Flag:** merging is the highest-risk feature in the MVP. A wrong merge means a citizen gets status updates about someone else's problem. Manual split must exist from day one; do not defer it.

### 6.6 Status check

- Any inbound message that matches the ticket ID pattern is treated as a status query, not a new grievance.
- Reply with the current status in plain Tamil plus the date of last change.
- Unknown ID: reply in Tamil that the number wasn't found and ask them to check it.

### 6.7 Automatic status updates

- Statuses: `Received` → `In progress` → `Resolved`, plus `Closed – no action possible`.
- On every status change, send a Tamil message to the citizen automatically. Staff write nothing.
- Message templates are fixed, pre-approved text with the ticket ID and status substituted in. No LLM-generated text goes to citizens. *(Generation risk is not worth it for four fixed messages.)*
- `Closed – no action possible` requires staff to pick a reason from a fixed list; the reason is included in the citizen's message.
- Rate limit: no more than one automated message per ticket per hour, to prevent an update storm from a staff member bulk-editing.

### 6.8 Staff dashboard

**Decision on your "you decide":** build a **web dashboard**, not a WhatsApp group and not a Google Sheet.

Reasoning:
- A WhatsApp group cannot show status, cannot merge duplicates, and cannot be tapped to update. It is a feed, not a workspace — the two features you called must-have (merge, auto-updates) are both impossible in it.
- A Google Sheet can display data but cannot reliably trigger the status-update message, has no access control, and one accidental sort destroys the dataset. It also looks amateur in a pitch, which matters given the MVP's purpose is winning a meeting.
- A single-screen web dashboard is roughly a weekend of work with AI assistance and is the thing you will actually demo on screen.

Requirements:
- One screen. A list of Issues, sorted urgent-first then oldest-first.
- Each row: category, short summary, report count, ward, status, age in days.
- Tap a row to expand: full transcript, audio playback, constituent tickets, status buttons.
- Status change is one tap, no confirmation dialog, no save button.
- Filter by status and category. No search in MVP.
- Access control: a single shared passcode. Not a user system.

> ⚠️ **Flag:** a shared passcode is acceptable for a prototype with fake data and unacceptable the moment real citizen data exists. v2 needs real auth.

### 6.9 Demo tooling

- Seed script generating ~60 tickets across 4 wards, 8 categories, realistic Tamil text, with 2–3 deliberate duplicate clusters (one large: 40+ reports of water) to demonstrate merging.
- Demo reset command restoring the seeded state.
- The demo number must be visibly distinct from any real service and must reply with a Tamil line stating it is a demonstration system. **Do not run a prototype that a real citizen could mistake for a working grievance channel.**

---

## 7. Data model sketch

```
Citizen
  id                 uuid
  phone_e164         string, unique, encrypted at rest
  preferred_language enum(ta, en)          -- inferred, overridable
  first_seen_at      timestamp
  consent_given_at   timestamp, nullable   -- null in prototype; required before v2 go-live

Ticket                                     -- one citizen report
  id                 uuid
  reference_code     string, unique        -- "TN-2451"
  citizen_id         fk -> Citizen
  issue_id           fk -> Issue, nullable -- set when merged
  raw_text           text, nullable        -- if typed
  audio_url          string, nullable      -- if voice; retained, never deleted on transcript edit
  transcript         text, nullable
  transcript_edited  boolean               -- true if staff corrected it
  asr_confidence     float, nullable
  language_detected  enum(ta, ta_latn, en, mixed)
  category           enum(...8 values...)
  category_source    enum(auto, staff)
  urgency            enum(normal, urgent)
  status             enum(received, in_progress, resolved, closed_no_action)
  close_reason       enum(...), nullable
  ward               string, nullable      -- free text in MVP; structured in v2
  needs_review       boolean               -- low ASR confidence or truncated audio
  created_at         timestamp
  status_changed_at  timestamp

Issue                                      -- a deduplicated real-world problem
  id                 uuid
  category           enum(...)
  ward               string, nullable
  summary            text                  -- generated from first ticket, staff-editable
  report_count       int                   -- denormalised; = count of linked tickets
  urgency            enum(normal, urgent)  -- max of constituent tickets
  status             enum(...)             -- authoritative; propagates to tickets
  created_at         timestamp
  status_changed_at  timestamp

StatusEvent                                -- append-only
  id                 uuid
  issue_id           fk -> Issue
  from_status        enum, nullable
  to_status          enum
  changed_by         string                -- "staff" | "system"
  created_at         timestamp

OutboundMessage                            -- every message sent to a citizen
  id                 uuid
  ticket_id          fk -> Ticket
  template_key       string
  rendered_body      text
  delivery_status    enum(queued, sent, delivered, failed)
  error_code         string, nullable
  created_at         timestamp
```

**Key modelling decisions:**

- **Ticket and Issue are separate entities.** This is the whole design. Citizens experience Tickets (their own complaint, their own ID, their own updates); staff work on Issues (the deduplicated problem). Collapsing these into one table makes merge/split impossible to undo.
- **Status lives on the Issue and propagates down.** Staff change one thing; every affected citizen is notified.
- **StatusEvent is append-only.** You will need it to compute time-to-first-response, and you cannot reconstruct history from a mutable field.
- **OutboundMessage is logged separately** so you can prove what was sent when a citizen says they were never told.
- **Audio is never deleted**, including after transcript correction. The transcript is derived data; the recording is the record.

---

## 8. Edge cases and failure states

| Case | Behaviour |
|---|---|
| **ASR returns garbage** | Ticket flagged `needs_review`. Citizen still gets a normal receipt with ID. Staff correct from audio. Never surface a bad transcript to the citizen. |
| **Voice note in a heavy dialect** | Expect materially worse accuracy. Same `needs_review` path. This is not solvable in MVP — do not pretend otherwise in the pitch. |
| **Message is not a grievance** (greeting, abuse, wrong number, forwarded spam) | Classify as non-grievance, reply once in Tamil, do not create a ticket, do not reply again to further non-grievance messages from that number within an hour. |
| **Same person files the same complaint three times** | Merge into their own existing ticket, do not create three. Do not tell them off. |
| **Wrong merge** | Staff split. The split ticket retains its original ID and its own status thread. |
| **Complaint spans two categories** | Pick one. Staff can change it. Do not build multi-category. |
| **Citizen replies to a status update with a new problem** | Treat as a new ticket. Do not append to a resolved ticket. |
| **Citizen sends a photo** | Reply that photos aren't supported yet; still create the ticket from any accompanying caption, or ask them to describe it in voice. |
| **WhatsApp API is down** | Queue inbound; retry outbound with backoff. Never lose an inbound message. A lost grievance is the one unrecoverable failure. |
| **Outbound message fails permanently** (blocked, invalid number) | Mark `failed`, surface in dashboard, do not retry indefinitely. |
| **Staff stop using the dashboard** | Backlog grows silently. Build a simple age indicator on the oldest open Issue. In v2 this becomes an alert. **This is the most likely real-world failure mode and no software fixes it.** |
| **A genuine emergency arrives** (medical, violence, threat to life) | Flag urgent, and the auto-reply must direct them to the appropriate emergency service rather than implying the office will handle it. **This must be in MVP, not v2.** A grievance bot must never be the only thing standing between someone and emergency help. |
| **Someone reports another person's private information** | No handling in MVP. Flag for v2. |
| **Demo number receives a real grievance from a real citizen** | Reply in Tamil that this is a test system and is not monitored, with a pointer to CM Helpline 1100. Do not create a ticket. |

---

## 9. Success metrics

You picked three. Three primary metrics is zero primary metrics — when volume rises and closure falls, you won't know whether to celebrate. Here's the split:

### Primary metric (the one that decides everything)

**Office adoption: is the designated staff member still opening the dashboard in week 12?**

Measured as: number of days in the final 14 days of the pilot with at least one staff status change.

**Target: 10 of 14 days.**

Why this and not the others: citizen volume can be driven by you promoting the number, and closure rate is largely outside the product's control (it depends on government departments acting). Staff adoption is the only metric that is both (a) genuinely caused by the product being good and (b) fatal if it fails. If Karthik stops opening it, nothing else matters. If he keeps opening it, everything else is fixable.

### Guardrail metrics (watch, don't optimise)

| Metric | Target | Reads as |
|---|---|---|
| Tickets captured | ≥300 over 90 days | Is anyone using it |
| Median time to first status change | <48 hours | Is the office responsive |
| % resolved within 30 days | ≥40% | Is anything actually happening |
| Duplicate merge precision | ≥90% correct | Is merging trustworthy |
| ASR `needs_review` rate | <30% | Is voice viable |
| Repeat filers | ≥20% file a second time | Did it earn trust |

Repeat filers is the sleeper metric. Someone coming back a second time is the strongest signal the first experience was worth their while.

### Prototype-stage success (before any pilot)

The prototype succeeds if **an MLA agrees to a 90-day pilot after seeing it.** That is a binary, and it is the only thing this build is for.

---

## 10. Open questions

**Blocking — resolve before building**

1. **Which ASR provider?** Bhashini (free, civic-use, unclear SLA) vs Sarvam vs a Whisper deployment. This decision sets the confidence threshold, cost, and whether Tanglish works at all. Test all three on 30 real Tamil voice samples first.
2. **Whose WhatsApp Business account?** Meta verification needs a registered business. Using Prime Edge Assets means a real-estate entity is the sender of civic grievance messages — check whether that's acceptable to you and defensible in the pitch.
3. **What ward granularity?** Free-text ward in MVP is a shortcut that will cause bad merges (two spellings of one ward = two Issues). Is a fixed ward list obtainable for the target constituency?

**Blocking before any real citizen touches it**

4. **DPDP consent flow.** What exactly does the Tamil consent notice say, when is it shown, and how does a citizen withdraw? Not designed. Prototype uses fake data specifically to avoid this.
5. **Who owns the data if the MLA later withdraws?** Deletion, export, and handover need to be agreed in writing before go-live, not after.
6. **What happens during Model Code of Conduct periods?** The pitch deck claims the tool pauses. Nobody has defined what "pauses" means operationally — intake stops? Updates stop? Everything?

**Non-blocking but unresolved**

7. **Is Persona B real?** Every assumption about office workflow is unvalidated. One conversation with any MLA office staffer would be worth more than a week of building.
8. **Does the office want a written record of unresolved complaints at all?** This may be the hidden objection that kills adoption, and the product currently assumes the answer is yes.
9. **What is the category list actually?** Mine is a guess.
10. **Cost at real scale.** Unknown until ASR provider and message volume are known.
