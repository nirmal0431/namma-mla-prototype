// Tamil ASR via Gemini (the F5 fix — Sarvam STT failed consistently on real
// WhatsApp voice, see docs/ideas/gemini-asr-migration.md). One multimodal call
// sends the raw audio bytes and asks for a verbatim Tamil transcript. It drops
// in behind the same transcribe() seam as Sarvam and is chosen by
// ASR_PROVIDER=gemini; the shared seam (src/lib/asr/index.ts) owns the gate, the
// timeout, and the graceful needs_review fallback, so this file — like the
// Sarvam adapter — only knows how to make the one call.
//
// WhatsApp voice is OGG/Opus; we hand Gemini `audio/ogg` inline. Gemini returns
// no calibrated confidence, so we mirror Sarvam's heuristic (a present transcript
// is usable, empty → needs_review). Provider-agnostic: Claude/other planned for
// the real version — only this adapter changes.

import { GoogleGenAI } from "@google/genai";
import { asrConfig, geminiApiKey } from "@/lib/config";
import type { StoredAudio } from "@/lib/whatsapp/media";
import type { Transcription } from "@/lib/asr/sarvam";

const PROMPT = `You are transcribing a Tamil voice note from a citizen reporting a local civic problem (water, electricity, roads, drainage, etc.) to a government office over WhatsApp. The speaker uses everyday spoken Tamil and may mix in English or Tanglish words and place names.

Return ONLY the verbatim transcript in Tamil script — no translation, no summary, no commentary, no quotation marks. Keep English/number words as spoken. If the audio is silent or unintelligible, return an empty string.`;

export async function transcribeGemini(audio: StoredAudio): Promise<Transcription> {
  if (!audio.bytes) return { transcript: "", confidence: 0, language: "ta" };

  const ai = new GoogleGenAI({ apiKey: geminiApiKey() });
  const base64 = Buffer.from(audio.bytes).toString("base64");

  const response = await ai.models.generateContent({
    model: asrConfig.llmModel,
    contents: [
      { text: PROMPT },
      // WhatsApp voice notes are OGG/Opus.
      { inlineData: { mimeType: "audio/ogg", data: base64 } },
    ],
    config: { temperature: 0 }, // transcription wants fidelity, not creativity
  });

  const transcript = (response.text ?? "").trim();
  return {
    transcript,
    confidence: transcript ? 0.85 : 0,
    language: "ta",
  };
}
