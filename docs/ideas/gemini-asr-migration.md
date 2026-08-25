# Gemini ASR migration (planned)

**Status:** BUILT & PROVEN (provider code + tests landed) — awaiting `ASR_PROVIDER=gemini` in prod + a live send. Promoted from "planned" 25 Aug after Sarvam STT failed consistently on real WhatsApp voice (F5); the Gemini adapter was then run against the real stored WhatsApp audio and transcribed it correctly on the first try, resolving both open risks (see below). Sarvam-vs-Gemini bake-off is moot (Sarvam is dead / Gemini works); a `eval-asr` harness for ongoing accuracy is deferred, optional.

**Seam shipped:** `src/lib/asr/index.ts` (dispatch + offline/simulated + timeout + graceful needs_review fallback) · `src/lib/asr/gemini.ts` (the adapter) · `src/lib/asr/sarvam.ts` (now a pure adapter, + F5 error logging). Gate: `ASR_PROVIDER` (default `sarvam`), `ASR_LLM_MODEL` override, `ASR_TIMEOUT_MS`. 6 seam tests (offline / dispatch / empty→needs_review / failure→needs_review). Intake imports `@/lib/asr` — nothing downstream changed.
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
- **Model audio support:** ✅ RESOLVED 25 Aug — `gemini-3.1-flash-lite` (the intake model) accepts AUDIO input and transcribed a real WhatsApp OGG/Opus Tamil voice note ACCURATELY ("எங்கள் பகுதியில் தண்ணீர் மூணு நாளா வரலை") — the exact audio Sarvam returned empty for. No pricier model needed; no format conversion needed. Both open risks (audio support + OGG/Opus) cleared in one shot.
- **Shared rate limit:** Gemini free tier caps ~15 req/min. ASR + intake on the same quota means a voice flood (the 42-msg cluster) throttles both, where Sarvam currently offloads ASR. Mitigate with billing on the key or backoff.
- **Elegant-but-risky option:** one multimodal call could do audio → transcript + category + facts in a single request (fuses ASR + A1, fewer hops). Deferred — keep them as two calls behind their seams so needs_review and transcript-correction stay clean.

## Not doing now

Build is deferred until the live test sweep (Hi-flow → 📱C gate/emergency/photos → staff mutations) is complete, so it doesn't churn code under test.
