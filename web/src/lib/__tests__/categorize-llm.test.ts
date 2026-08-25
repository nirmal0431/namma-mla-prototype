import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock the Gemini SDK so no test ever hits the network. `vi.hoisted` gives us a
// handle on the generateContent mock that the hoisted vi.mock factory can close
// over. Each test sets its resolved/rejected value.
const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

import { categorizeSmart } from "@/lib/categorize-llm";

// The contract this file protects (docs/ideas/give-the-bot-a-brain.md, A1):
//  - When the gate is on and the model answers, its understanding maps through.
//  - ANY failure — gate off, missing key, thrown error, bad JSON, unknown
//    category — falls back to the deterministic keyword categorise(), which is
//    already covered by categorize.test.ts. categorizeSmart never throws.

function okJson(obj: unknown) {
  return { text: JSON.stringify(obj) };
}

describe("categorizeSmart — gate off (default)", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllEnvs());

  it("short-circuits to the keyword result and never constructs the client", async () => {
    // No INTAKE_LLM / GEMINI_API_KEY set — offline dev, simulator, unit tests.
    const r = await categorizeSmart("குடிநீர் மூணு நாளா வரலை");
    expect(r.category).toBe("water");
    expect(r.source).toBe("keyword");
    expect(r.summary).toBeNull();
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("stays offline when INTAKE_LLM=1 but no API key is set", async () => {
    vi.stubEnv("INTAKE_LLM", "1");
    // GEMINI_API_KEY deliberately unset -> intakeLlmEnabled() is false.
    const r = await categorizeSmart("மின்சாரம் இல்லை");
    expect(r.category).toBe("electricity");
    expect(r.source).toBe("keyword");
    expect(generateContent).not.toHaveBeenCalled();
  });
});

describe("categorizeSmart — gate on", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("INTAKE_LLM", "1");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("maps a valid model response through, including summary and facts", async () => {
    generateContent.mockResolvedValue(
      okJson({
        category: "water",
        urgency: "urgent",
        summary: "தண்ணீர் வரல / no water 3 days",
        facts: { what: "no water", where: "3rd street", sinceWhen: "3 days", severity: "high" },
      }),
    );

    const r = await categorizeSmart("3 naala thanni varala, romba kastam");
    expect(generateContent).toHaveBeenCalledOnce();
    expect(r.source).toBe("llm");
    expect(r.category).toBe("water");
    expect(r.urgency).toBe("urgent");
    expect(r.summary).toBe("தண்ணீர் வரல / no water 3 days");
    expect(r.facts).toEqual({
      what: "no water",
      where: "3rd street",
      sinceWhen: "3 days",
      severity: "high",
    });
  });

  it("clamps an unknown category to 'other' and a bad urgency to 'normal'", async () => {
    generateContent.mockResolvedValue(
      okJson({ category: "healthcare", urgency: "critical", summary: null, facts: null }),
    );

    const r = await categorizeSmart("something the model mislabels");
    expect(r.category).toBe("other");
    expect(r.urgency).toBe("normal");
    expect(r.source).toBe("llm");
  });

  it("tolerates a ```json fenced response", async () => {
    generateContent.mockResolvedValue({
      text: "```json\n" + JSON.stringify({ category: "roads", urgency: "normal" }) + "\n```",
    });

    const r = await categorizeSmart("road la periya pothole");
    expect(r.category).toBe("roads");
    expect(r.source).toBe("llm");
  });

  it("falls back to the keyword result when the model throws", async () => {
    generateContent.mockRejectedValue(new Error("429 quota exceeded"));

    const r = await categorizeSmart("சாக்கடை நிரம்பி வழியுது");
    expect(r.category).toBe("drainage"); // keyword still gets it right
    expect(r.source).toBe("keyword");
  });

  it("falls back when the model returns unparseable text", async () => {
    generateContent.mockResolvedValue({ text: "sorry, I cannot help with that" });

    const r = await categorizeSmart("ரேஷன் கார்டு பிரச்சனை");
    expect(r.category).toBe("ration");
    expect(r.source).toBe("keyword");
  });

  it("falls back when the model returns an empty response", async () => {
    generateContent.mockResolvedValue({ text: undefined });

    const r = await categorizeSmart("விதவை ஓய்வூதியம் வரலை");
    expect(r.category).toBe("pension");
    expect(r.source).toBe("keyword");
  });

  it("does not call the model for an empty message", async () => {
    const r = await categorizeSmart("   ");
    expect(r.category).toBe("other");
    expect(r.source).toBe("keyword");
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("maps the model's emergency flag through (F4 part 2)", async () => {
    generateContent.mockResolvedValue(
      okJson({ category: "other", urgency: "normal", emergency: true }),
    );
    const r = await categorizeSmart("என் அப்பா மயங்கி விழுந்தார்");
    expect(r.emergency).toBe(true);
  });

  it("defaults emergency to false when the model omits it", async () => {
    generateContent.mockResolvedValue(okJson({ category: "water", urgency: "normal" }));
    const r = await categorizeSmart("தண்ணீர் வரலை");
    expect(r.emergency).toBe(false);
  });
});

describe("categorizeSmart — emergency on the keyword path", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllEnvs());

  it("is never an emergency when the gate is off", async () => {
    const r = await categorizeSmart("என் அப்பா மயங்கி விழுந்தார்");
    expect(r.source).toBe("keyword");
    expect(r.emergency).toBe(false);
  });
});
