// Tamil ASR via Sarvam AI (CONTEXT.md: provider decided, bake-off dropped).
// Live: POST the audio to Sarvam's speech-to-text. Offline: return the
// simulator-provided transcript, or a low-confidence placeholder so a real-but-
// offline intake still produces a needs_review ticket rather than crashing.
//
// We store transcript + confidence + detected language. The confidence drives
// the needs_review flag (see config.NEEDS_REVIEW_THRESHOLD). We NEVER send the
// transcript back to the citizen.

import { sarvamConfig } from "@/lib/config";

export interface Transcription {
  transcript: string;
  confidence: number; // 0..1
  language: string; // ta | ta_latn | en | mixed
}

// The Sarvam adapter — one real STT call. The provider dispatch, the
// offline/simulated path, and the graceful needs_review fallback all live in the
// shared seam (src/lib/asr/index.ts); this file only knows how to talk to Sarvam.
export async function callSarvam(bytes: Uint8Array): Promise<Transcription> {
  const form = new FormData();
  form.append("model", sarvamConfig.model);
  form.append("language_code", "ta-IN");
  form.append(
    "file",
    new Blob([bytes as BlobPart], { type: "audio/ogg" }),
    "voice.ogg",
  );

  const res = await fetch(sarvamConfig.url, {
    method: "POST",
    headers: { "api-subscription-key": sarvamConfig.apiKey },
    body: form,
  });
  if (!res.ok) {
    // Fail soft: keep the audio, flag for review rather than dropping the ticket.
    // LOG the status (F5) — a silent empty return here hid a persistent 403 for a
    // whole session; a one-line log makes the next ASR outage diagnosable.
    console.error(
      `[asr] Sarvam STT ${res.status} ${res.statusText}: ${(await res.text()).slice(0, 200)}`,
    );
    return { transcript: "", confidence: 0, language: "ta" };
  }
  const data = (await res.json()) as {
    transcript?: string;
    language_code?: string;
  };
  return {
    transcript: data.transcript ?? "",
    // Sarvam's STT does not always return a numeric confidence; treat a present
    // transcript as usable until calibration says otherwise.
    confidence: data.transcript ? 0.85 : 0,
    language: data.language_code?.startsWith("ta") ? "ta" : "mixed",
  };
}
