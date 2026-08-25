// The Tamil ASR seam. Intake calls transcribe(audio, simulated) and never cares
// which provider ran. This file owns everything provider-independent:
//   1. Provider dispatch (ASR_PROVIDER: sarvam by default, gemini when set).
//   2. The offline / simulated path — no key or no bytes → the simulator's hint,
//      or an empty needs_review result. Keeps dev, the simulator, and the unit
//      tests fully offline (they never touch the network).
//   3. A timeout + a GRACEFUL fallback: any real-call failure (throw, timeout,
//      network, quota) degrades to the same empty needs_review transcript, with
//      the audio retained — intake never crashes on a bad ASR day. This is the
//      safety guarantee the F5 Sarvam outage proved we need.
//
// Adding a provider = one adapter file + a branch here; nothing downstream moves.

import {
  asrProvider,
  sarvamLive,
  geminiApiKey,
  ASR_TIMEOUT_MS,
} from "@/lib/config";
import type { StoredAudio } from "@/lib/whatsapp/media";
import { callSarvam, type Transcription } from "@/lib/asr/sarvam";
import { transcribeGemini } from "@/lib/asr/gemini";

export type { Transcription };

interface SimulatedResult {
  transcript: string;
  confidence: number;
  language: string;
}

const NEEDS_REVIEW: Transcription = { transcript: "", confidence: 0, language: "ta" };

export async function transcribe(
  audio: StoredAudio,
  simulated?: SimulatedResult,
): Promise<Transcription> {
  const provider = asrProvider();
  const keyReady = provider === "gemini" ? Boolean(geminiApiKey()) : sarvamLive();

  if (audio.bytes && keyReady) {
    try {
      const real =
        provider === "gemini"
          ? transcribeGemini(audio)
          : callSarvam(audio.bytes);
      return await withTimeout(real, ASR_TIMEOUT_MS);
    } catch (err) {
      // Timeout / network / quota — non-fatal. The audio is retained; the ticket
      // lands in needs_review and a staffer transcribes it by ear.
      console.error(
        `[asr] ${provider} transcription failed, degrading to needs_review:`,
        err,
      );
      return NEEDS_REVIEW;
    }
  }

  // Offline: the simulator's hint if present, else an empty needs_review result.
  if (simulated) {
    return {
      transcript: simulated.transcript,
      confidence: simulated.confidence,
      language: simulated.language,
    };
  }
  return NEEDS_REVIEW;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}
