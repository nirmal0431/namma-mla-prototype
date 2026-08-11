# Namma MLA — Live Demo Script (Path A)

**Path A = the controlled laptop demo.** No live WhatsApp number, no internet dependency — everything runs on your machine against the seeded data. This is the version to pitch *before* an MLA has committed. It is enough to win a pilot.

**The whole demo is ~5 minutes and 5 beats.** You drive the citizen side from a terminal; the room watches the staff **dashboard** on screen. Every message the citizen's "phone" would receive prints in the terminal so the room sees both sides.

---

## Before you walk in

Two terminals + a browser. Do this once, before the meeting:

```bash
cd web
npm run reset && npm run seed     # clean state: the 42-ticket Gandhi Nagar water cluster
```

**Terminal A — the dashboard (leave running):**
```bash
npm run dev
```
Open the browser to the dashboard, sign in with the shared passcode, and leave it on the issue list. This is what the room looks at.

**Terminal B — the citizen side (you type here during the demo):**
```bash
npm run demo
```
It pauses before each beat and waits for you to press **Enter**, so you control the pace. (`npm run demo -- --auto` runs with no pauses — use it only to rehearse.)

> **Golden rule for the water demo:** the strongest visual is the **42 → 43 fold**. Do not reseed or poke the data between rehearsal and the real thing without re-running `reset && seed`.

---

## Where the demo sits in the deck

Present **slides 1–6** (problem → what it does → both sides of how it works). Then **run the live demo as the proof for slides 7–9** (dedup, private-by-default, safety). Close on **slides 10–11** (the ask). The demo *is* slides 7–9 happening for real.

| Deck | You say (the frame) | You do |
|---|---|---|
| 1–3 | "Your office is drowning in paper and gets no credit for the work it does." **Never** say *transparency* or *accountability*. | Slides only |
| 4 | "It won't make government faster. It makes every request legible, trackable, countable." | Slides only |
| 5–6 | Walk Lakshmi's loop and Karthik's screen. | Point at the dashboard list |
| **7** | "Here's the moment." | **Beat 1** (live) |
| — | "And she can follow it without ever coming to the office." | **Beat 2** (live) |
| **9** | "The guardrails are in the prototype, not the promise." | **Beats 3 & 4** (live) |
| **8** | "Private by default — and it gives the office credit." | **Beat 5** (live) |
| 10–11 | The ask: a 90-day pilot, one constituency. **No pricing on any slide — handle price verbally if asked.** | Slides only |

---

## The five beats

Each beat: press **Enter** in Terminal B, read the talk track, then point at the dashboard.

### Beat 1 — Twenty reports become one  *(the money shot)*
- **Say:** "A resident in Gandhi Nagar sends a twenty-second Tamil voice note — no water for three days."
- **Happens:** she gets a receipt (`TN-####`). On the dashboard it does **not** add a new row — it **folds into the existing water issue: 42 → 43**.
- **Point at:** the water issue's report count. **Refresh the dashboard** to show it tick up.
- **Land it:** "Staff handle this once, not forty-three times."

### Beat 2 — Checking status without typing
- **Say:** "She wants to know what's happening. She doesn't type — she can barely read. She just **forwards our receipt back**."
- **Happens:** she gets the current status in Tamil + the date it last changed.
- **Land it:** "No app, no login, no typing a reference number wrong. That's the whole interface." *(This is the staffer-interview fix — always demo the **forward** gesture, never typing.)*

### Beat 3 — Safety: emergencies route to help
- **Say:** "Someone messages the number in a medical emergency."
- **Happens:** **no ticket** — it points straight to **108 / 112**.
- **Land it:** "A grievance bot must never be the only thing between someone and help."

### Beat 4 — The demo number refuses real grievances
- **Say:** "This is a demo number. A real citizen finds it and sends a genuine complaint."
- **Happens:** **no ticket** — it says it's a demonstration and redirects to **CM Helpline 1100**.
- **Land it:** "We never manufacture disappointment or attach your name to a complaint no one is acting on."

### Beat 5 — One tap updates everyone
- **Say:** "Staff resolve an issue in one tap."
- **Happens:** **every citizen** linked to that issue is messaged in Tamil, automatically — staff write nothing.
- **Land it:** "The office does the work. This makes it visible, countable, and yours." → go to slides 10–11.

---

## If something goes wrong
- It's all **local and offline** — there's no wifi or API to fail mid-demo. If the DB hiccups, `npm run reset && npm run seed` and restart Terminal B.
- If a beat errors, keep talking and move on — the dashboard (Terminal A) still shows the seeded story, which carries slides 6–8 on its own.
- Have a couple of **dashboard screenshots** on a slide as a hard fallback.

## Reset between runs (you can demo twice in one day)
```bash
npm run reset && npm run seed
```
Reference codes (`TN-####`) never rewind, so a second run just continues the numbering — which is realistic.

---

## Two things never to say
1. **"Transparency" / "accountability."** The frame is *workload and credit*, never a public record of unsolved complaints.
2. **Pricing.** Not on any slide. Handle verbally if asked.
