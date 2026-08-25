# Gemini ASR migration (planned)

**Status:** ACCEPTED FIX — promoted from "planned" on 25 Aug 2026 after live testing proved Sarvam STT fails consistently on real WhatsApp voice (empty transcript on 📱A + 📱B, even after a fresh key + redeploy; see checklist F5). Build after the current live test sweep. **The bake-off must also settle whether the failure was OGG/Opus format** (WhatsApp voice) vs account/credits — the Gemini implementation must accept WhatsApp's audio directly.
**Goal:** Replace Sarvam AI with Gemini for Tamil voice-note transcription, consolidating ASR + intake on one provider.

## Why

- A1 semantic intake already runs on Gemini (`categorize-llm.ts`). Moving ASR to Gemini too = one provider, one key, one bill, one seam to reason about.
- The ASR seam is already clean: `transcribe(bytes) → { transcript, confidence, language }` in `web/src/lib/asr/sarvam.ts`. A Gemini implementation drops in behind the same interface — everything downstream (needs_review, truncated, categorize, staff transcript-correction) is untouched.
- **The confidence signal is already fake.** Sarvam returns no numeric confidence; the code sets `confidence: data.transcript ? 0.85 : 0`. So `needs_review` is really "got text or not." Gemini can produce the identical shape — no signal is lost.

## The plan (mirror how A1 shipped)

1. **Add `web/src/lib/asr/gemini.ts`** implementing the same `transcribe()` interface. Multimodal call: audio bytes → Tamil transcript; confidence heuristic (present → 0.85, empty/error → 0 → needs_review); detect language (ta / ta_latn / en / mixed).
2. **Gate it: `ASR_PROVIDER=gemini`** (default `sarvam`), so the swap is reversible and offline dev/tests are untouched — same discipline as `INTAKE_LLM`. Keep Sarvam as the fallback on any Gemini failure/timeout so intake never breaks.
3. **Bake-off harness `web/scripts/eval-asr.ts`** (twin of `eval-categorize.ts`): Sarvam vs Gemini over ~30 gold Tamil voice samples (dialects: Chennai / Madurai / Nellai / Kongu + Tanglish code-mixing). Let evidence pick the provider — do NOT drop Sarvam blind. This is the ~30-sample calibration the project has wanted since Phase 0.

## Open questions / risks (resolve during build)

- **Tamil quality is the whole risk (CONTEXT risk #1).** Sarvam is Indic-specialised; Gemini is general-purpose. A specialist can beat a generalist on dialect + Tanglish — the bake-off decides. If Gemini loses, keep Sarvam.
- **Model audio support:** confirm `gemini-3.1-flash-lite` (the intake model) accepts AUDIO input. Lite tiers are sometimes text/image only — may need full Flash, which costs more.
- **Shared rate limit:** Gemini free tier caps ~15 req/min. ASR + intake on the same quota means a voice flood (the 42-msg cluster) throttles both, where Sarvam currently offloads ASR. Mitigate with billing on the key or backoff.
- **Elegant-but-risky option:** one multimodal call could do audio → transcript + category + facts in a single request (fuses ASR + A1, fewer hops). Deferred — keep them as two calls behind their seams so needs_review and transcript-correction stay clean.

## Not doing now

Build is deferred until the live test sweep (Hi-flow → 📱C gate/emergency/photos → staff mutations) is complete, so it doesn't churn code under test.
