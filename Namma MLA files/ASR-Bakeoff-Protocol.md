# Tamil ASR Bake-Off — Protocol

**Purpose:** pick the ASR provider for Namma MLA before writing any bot code.
**Time:** ~2 days (1 collecting audio, 1 running and scoring).
**Decision this unblocks:** provider, confidence threshold, cost model, and whether voice-first is viable at all.

---

## Why this comes first

Every other decision hangs off it:

- If word error rate is above ~40% on your real audio, **voice-first is not viable** and the product becomes menu-driven with voice as a secondary channel. That's a different product.
- The confidence threshold for the `needs_review` flag can't be set without measured data.
- Cost per minute varies by an order of magnitude across providers and drives the monthly running cost.
- Tanglish handling varies wildly and nobody publishes benchmarks for it.

Don't skip to building the bot and "swap the ASR later." The transcript quality determines whether auto-categorisation and duplicate-merge work at all.

---

## Step 1 — Build the test set (this is the hard part)

**Target: 30 clips. Not fewer.** Below ~25 the numbers are noise.

Do **not** use clean studio Tamil or TTS-generated audio. It will make every provider look good and tell you nothing.

### Composition

| Bucket | Clips | Why |
|---|---|---|
| Standard spoken Tamil, quiet | 6 | Baseline — best case |
| Standard Tamil, background noise (street, fan, TV) | 6 | Realistic — most voice notes |
| Regional dialect (Madurai, Kongu, Nellai, Chennai) | 8 | Where providers fail |
| Tanglish / code-mixed | 5 | "Water problem irukku", "current போச்சு" |
| Elderly speaker (60+) | 3 | Slower, different phonation |
| Very short (<5 sec) | 2 | Providers often mangle these |

### How to collect

Fastest legitimate route: ask 8–10 people you know across different districts to send you a WhatsApp voice note describing a made-up civic complaint in their own words. Give them a scenario, not a script — "your street has had no water for three days, tell the MLA office."

**Critical:** record them as actual WhatsApp voice notes, not phone recordings. WhatsApp applies Opus compression that degrades audio, and that degradation is part of what you're testing.

### Ground truth

For each clip, write what was *actually said*, in Tamil script, by hand. This is tedious and there is no shortcut — the ground truth is the entire experiment. Get a second person to check 5 of them.

Normalise before scoring: strip punctuation, collapse whitespace, standardise numerals to one form. The scorer does this, but be consistent in what you write.

### File layout

```
bakeoff/
  audio/
    001.ogg
    002.ogg
    ...
  ground_truth.csv     # clip_id, bucket, transcript
  results/             # scorer writes here
```

`ground_truth.csv`:
```csv
clip_id,bucket,transcript
001,standard_quiet,எங்க தெருவில் மூணு நாளா தண்ணீர் வரல
002,dialect_madurai,...
```

---

## Step 2 — The contenders

Test **four**. Three is too few to see a pattern; five wastes a day.

| Provider | Why it's in | Watch for |
|---|---|---|
| **Bhashini** (AI4Bharat IndicConformer) | Government-backed, free or near-free for civic use, built specifically for Indic languages | SLA and uptime are unclear; check whether it's fast enough for a 10-second reply |
| **Sarvam AI** | India-focused commercial, tuned for Indian languages and code-mixing | Cost at volume |
| **OpenAI Whisper** (`large-v3` via API or self-hosted) | Strong multilingual baseline, well documented | Tamil is not its strongest language; self-hosting adds ops burden you don't want |
| **Google Cloud Speech-to-Text** (`ta-IN`) | Mature, reliable, good infrastructure | Cost, and weaker on dialect and code-mixing than Indic-specific models |

⚠️ Provider capabilities and pricing shift fast. Verify current pricing and Tamil support on each provider's own docs before you run this — my knowledge here may be stale.

### Register for all four before you start

API access approval is the thing that will delay you, not the code. Do this on day one while you're collecting audio.

---

## Step 3 — What to measure

### Primary: Word Error Rate (WER)

Standard formula: `(substitutions + deletions + insertions) / reference_word_count`.

**But Tamil WER is misleading.** Tamil is agglutinative — one word carries suffixes that English would spell as separate words. A single wrong suffix marks the whole word wrong, so Tamil WER reads worse than the transcript actually is.

So also measure:

### Secondary: Character Error Rate (CER)

More forgiving of morphology, better proxy for "is this readable by a human."

### The one that actually matters: Intent Preservation Rate

For each clip, ask a human (you): **reading only the transcript, can you tell what the complaint is and where?**

Score 0 or 1. That's it.

This is the real product requirement. A transcript with 45% WER that still clearly says "water, three days, Ward 7" is a *success* for your use case. A transcript with 25% WER that turns "தண்ணீர்" (water) into "தண்டனை" (punishment) is a failure. WER can't see that difference; you can.

**Target: ≥85% intent preservation.** Below 70%, voice-first is not viable.

### Also log

- Latency per clip (p50 and p95) — you need a reply inside 10 seconds
- Cost per minute
- Whether the provider returns a usable confidence score (many don't; if not, you can't build the `needs_review` flag from it and need a proxy)

---

## Step 4 — Run it

Use `run_bakeoff.py` (next file). It:

1. Reads `ground_truth.csv`
2. Sends each clip to each configured provider
3. Records transcript, latency, and confidence
4. Computes WER and CER per clip and per bucket
5. Writes `results/raw.csv` and `results/summary.csv`
6. Generates `results/intent_review.csv` — a blind form for you to score intent by hand

**Score intent blind.** The script shuffles rows and hides the provider name. Otherwise you will unconsciously favour whichever one you already like.

---

## Step 5 — Decide

Pick on this order of priority:

1. **Intent preservation on the dialect and Tanglish buckets.** This is where the product lives or dies. Standard-quiet performance is table stakes; everyone passes it.
2. **p95 latency under 8 seconds.** Above that, the confirmation reply feels broken.
3. **Cost at 500 voice notes/month.**
4. **Overall WER/CER** as a tiebreaker only.

### Setting the confidence threshold

Once you have a winner, plot its confidence score against your intent-preservation score. Pick the threshold that catches ~90% of intent failures. That becomes the `needs_review` trigger in the PRD.

If the provider gives no confidence score, use these proxies instead:
- transcript length under 4 words
- audio duration over 90 seconds
- transcript contains no recognisable category keyword

### If nothing clears 70% intent preservation

Don't ship voice-first. Restructure:
- Guided menu ("1 for water, 2 for electricity...") as primary
- Voice note attached as evidence for staff to listen to, not transcribed for automation
- Staff transcribe manually from audio during triage

This is a worse product but an honest one. Better to find out now than after an MLA has staked their name on it.

---

## What this protocol does not tell you

- How it performs on speakers from districts you didn't sample
- Whether accuracy holds as volume scales (providers throttle)
- How it handles two people talking in one voice note — common in real use, and not in this test set
- Long-term pricing stability

Re-run a reduced version (10 clips) whenever you change provider or a provider changes model version.
