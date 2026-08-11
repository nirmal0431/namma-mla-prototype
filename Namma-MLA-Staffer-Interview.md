# Namma MLA — Office-Staffer Interview Guide

**Why this exists:** the entire product rests on one unvalidated person — the MLA-office staffer who would actually use the dashboard (the "Karthik" persona). Nobody has interviewed a real one. The roadmap calls this **worth more than a week of building.** One good 40-minute conversation can confirm the product or kill a wrong assumption before you build another line.

**The single most important thing to learn:** *Where does the staffer's time actually go on petitions today, and would a screen make their day lighter or scarier?* If it makes it scarier, nothing else matters.

---

## Rules of the room (read before you go)

1. **Do not pitch. Do not demo.** The moment they know you have a product to sell, they tell you what you want to hear. This is a conversation about *their* work, not yours.
2. **Ask about the last real instance, not the general case.** "Walk me through the last petition you handled this morning" beats "how do you usually handle petitions?" People narrate the specific truthfully and generalise politely.
3. **Talk 20%, listen 80%.** Silence is your best tool — let them fill it.
4. **Chase the emotion.** When they sigh, complain, or laugh — stop and dig. That's where the real pain (or the real objection) is.
5. **Never lead.** Not "isn't it hard when you get duplicates?" — instead "tell me about the last time two people reported the same thing."
6. **You're testing to be wrong.** Go in hoping to *disprove* an assumption. A cheerful "yes that's all correct" is a failed interview.

---

## How to land the meeting

- **Who:** the person who actually logs/handles petitions — not the MLA, not the PA. Party workers, a friendly councillor's office, or a former office staffer all count. A retired or ex-office person is often the most candid.
- **The ask:** "I'm trying to understand how a busy office handles citizen petitions — could I ask you about your work for half an hour? I'm not selling anything." That's true, and it opens doors a sales ask won't.
- **Where:** their turf, informal. Tea helps.

---

## Warm-up (5 min)

- How long have you worked here? What's a normal day look like?
- Of everything you do, where do petitions/grievances fit — big part of the day or one of many things?

*(Listen for: is petition-handling even a meaningful slice of their time? Our whole pitch assumes it's a burden.)*

---

## Core sections

Each section names the **assumption we're testing** and the **answer that would worry us.**

### 1. The flow — how petitions actually arrive
> *Testing: that intake is paper/walk-in and messy, and WhatsApp is realistic.*
- Walk me through the last petition you handled. Start from how it reached you.
- In a normal week, roughly how many come in? Through what — walk-in, paper, phone, WhatsApp, grievance day?
- Do people already message the office on WhatsApp? Do they send **voice notes**? Photos?
- **Worry if:** volume is tiny, or everything already flows through a system that works, or nobody uses WhatsApp with the office.

### 2. The receipt gap
> *Testing: citizens get no acknowledgment today (our core wedge).*
- When someone hands over a petition, what do they walk away with? Anything in writing? A number?
- How do they check on it later? What do you tell them?
- **Worry if:** there's already a receipt/number system people trust.

### 3. Duplicates
> *Testing: the same issue really does arrive many times (validates auto-dedup — the 42→1 hero).*
- Tell me about the last time several people reported the same problem. How did you know it was the same? What did you do?
- Does that happen a lot, or rarely?
- **Worry if:** duplicates are rare, or they already spot and merge them effortlessly.

### 4. Triage
> *Testing: prioritisation is ad hoc (validates urgent-first).*
- When ten things come in the same day, how do you decide what to deal with first?
- **Worry if:** there's already a clear, working priority system.

### 5. Follow-up load  ← *the big one*
> *Testing: chasing/checking eats their time — and whether an auto-update + forward-to-check actually reduces walk-ins.*
- How much of your day is people coming back or calling to ask "what happened to my complaint?"
- If a citizen could get an automatic update and check status from their phone — would that actually reduce the people at your counter, or would they still come in to be sure?
- Specifically: the elderly, less-literate person with no one to help — does anything short of coming in person satisfy them?
- **Worry if:** follow-ups aren't a burden, OR they're certain people will always come in regardless. *(This directly tests the staffer-role-play finding that status-check must be a forward, not typing — and whether it even moves the needle.)*

### 6. Record-keeping & credit
> *Testing: the office can't count its own throughput, and being able to would help (validates the "credit" frame).*
- Do you keep any record of how many petitions came in or got closed? Register, Excel, nothing?
- Does anyone — the MLA, seniors — ever ask "how many did we handle/close last month"? What do you say?
- **Worry if:** they already have clean numbers, or nobody ever asks.

### 7. The blame fear  ← *make-or-break*
> *Testing: a written list of complaints reads as a threat unless it's private (validates private-by-default).*
- If there were a screen showing every complaint with dates on it — would that help you, or make you nervous?
- Who would be able to see it? Would that change your answer?
- If a complaint sat unsolved for weeks because it's the department's job, not yours — would the list make that *your* problem?
- **Worry if:** any version of a tracked list feels like a stick to beat them with. *(If so, private-by-default and the "credit not scorecard" framing must be front-and-centre — or the product is a hard sell to the very person who has to use it.)*

### 8. Emergencies
> *Testing: they get life-safety messages and it matters (validates emergency routing).*
- Do people ever message the office with real emergencies — medical, safety? What happens then?

### 9. Would they actually use it?
> *Testing: the success metric — a staffer still opening the dashboard at week 12.*
- If a tool did the sorting and the citizen updates for you, but you had to open one screen for ~30 minutes a day — realistically, would you? What would make you stop?
- Who decides whether this office adopts a new tool — you, or the MLA?

---

## Kill-criteria (answers that should stop you)

Take these seriously — they're the point of the exercise:

- Petition-handling is a trivial part of the day → the burden we're solving isn't real for them.
- Duplicates are rare / already handled → the hero feature has no audience.
- Any tracked list feels like a threat, even a private one → adoption fails at the user.
- "People will always come to the counter no matter what" → the follow-up-reduction value evaporates.
- The MLA alone decides tools and the staffer's experience is irrelevant → you're pitching the wrong person entirely.

None of these is fatal on its own, but two or three together mean **stop and rethink the pitch before building more.**

---

## Wrap (2 min)

- "If I could wave a wand and fix one thing about handling petitions, what should it be?" *(Their answer, unprompted, is gold — compare it to what you built.)*
- "Who else does this kind of work that I should talk to?" *(One interview becomes three.)*
- Only now, if it feels right: "I'm building something in this space — could I show you a five-minute version sometime and get your reaction?" *(A soft door to Path A — never the reason you came.)*

---

## After

- Write it up within the hour, while it's fresh — quotes verbatim where you can.
- Score each assumption above: **confirmed / dented / killed.**
- Update `CONTEXT.md` — especially the Karthik persona (marked ⚠ unvalidated) and any assumption that got dented.
- One interview isn't validation; **three** starts to be. Book the next before you leave.
