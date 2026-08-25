import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock the Gemini SDK so no test hits the network (same pattern as the intake
// LLM tests). The hoisted handle lets each test set the generateContent result.
const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

import { transcribe } from "@/lib/asr";
import type { StoredAudio } from "@/lib/whatsapp/media";

// The contract this file protects (docs/ideas/gemini-asr-migration.md):
//  - Default provider is Sarvam; with no key the seam stays fully offline.
//  - ASR_PROVIDER=gemini + a key routes real bytes to the Gemini adapter.
//  - ANY real-call failure (throw / empty) degrades to an empty needs_review
//    transcript with the audio retained — transcribe() never throws.
//  - Gemini gives no confidence, so a present transcript → 0.85, empty → 0.

const audio: StoredAudio = { audioUrl: "https://x/voice.ogg", bytes: new Uint8Array([1, 2, 3]), stub: false };
const noBytes: StoredAudio = { audioUrl: "stub://audio/x.ogg", stub: true };
const sim = { transcript: "தண்ணீர் வரலை", confidence: 0.9, language: "ta" };

describe("transcribe — offline (no provider key)", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllEnvs());

  it("returns the simulator hint and never calls a model", async () => {
    // Default provider = sarvam, no SARVAM key set -> offline.
    const r = await transcribe(noBytes, sim);
    expect(r).toEqual(sim);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("returns an empty needs_review result when there is no hint", async () => {
    const r = await transcribe(noBytes);
    expect(r).toEqual({ transcript: "", confidence: 0, language: "ta" });
  });

  it("stays offline for ASR_PROVIDER=gemini when no GEMINI_API_KEY is set", async () => {
    vi.stubEnv("ASR_PROVIDER", "gemini");
    const r = await transcribe(audio, sim);
    expect(r).toEqual(sim);
    expect(generateContent).not.toHaveBeenCalled();
  });
});

describe("transcribe — Gemini provider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ASR_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("routes real bytes to Gemini and returns the transcript at 0.85", async () => {
    generateContent.mockResolvedValue({ text: "  தண்ணீர் மூணு நாளா வரலை  " });
    const r = await transcribe(audio, sim);
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(r.transcript).toBe("தண்ணீர் மூணு நாளா வரலை"); // trimmed
    expect(r.confidence).toBe(0.85);
    expect(r.language).toBe("ta");
  });

  it("treats an empty transcript as needs_review (confidence 0)", async () => {
    generateContent.mockResolvedValue({ text: "" });
    const r = await transcribe(audio, sim);
    expect(r).toEqual({ transcript: "", confidence: 0, language: "ta" });
  });

  it("degrades to needs_review (never throws) when the model call fails", async () => {
    generateContent.mockRejectedValue(new Error("429 RESOURCE_EXHAUSTED"));
    const r = await transcribe(audio, sim);
    expect(r).toEqual({ transcript: "", confidence: 0, language: "ta" });
  });
});
