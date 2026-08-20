import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock the Gemini SDK so no test ever hits the network. Same hoisted-handle
// pattern as categorize-llm.test.ts.
const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

import {
  computeClusterStats,
  deterministicBrief,
  summariseCluster,
  type ClusterInput,
  type ClusterTicket,
} from "@/lib/copilot";

// The contract this file protects (docs/ideas/staffer-copilot.md, Direction B):
//  - The NUMBERS are computed deterministically in code, never by the model.
//  - summariseCluster is OFF unless COPILOT=1 AND a key is set; on ANY failure
//    it returns null (caller keeps the per-ticket AI reads). It never throws.

const DAY = 24 * 60 * 60 * 1000;
function daysAgo(n: number): Date {
  return new Date(Date.now() - n * DAY);
}

function ticket(over: Partial<ClusterTicket> = {}): ClusterTicket {
  return {
    aiSummary: null,
    aiFacts: null,
    rawText: null,
    transcript: null,
    urgency: "normal",
    ward: null,
    createdAt: daysAgo(0),
    ...over,
  };
}

describe("computeClusterStats — the deterministic layer", () => {
  it("counts reports, oldest age, and urgent flags", () => {
    const input: ClusterInput = {
      category: "water",
      ward: null,
      tickets: [
        ticket({ createdAt: daysAgo(5), urgency: "urgent" }),
        ticket({ createdAt: daysAgo(2) }),
        ticket({ createdAt: daysAgo(0) }),
      ],
    };
    const s = computeClusterStats(input);
    expect(s.reportCount).toBe(3);
    expect(s.oldestDays).toBe(5);
    expect(s.urgentCount).toBe(1);
  });

  it("dedupes localities from facts.where, falling back to the ward", () => {
    const input: ClusterInput = {
      category: "water",
      ward: "kavanthandalam",
      tickets: [
        ticket({ aiFacts: { what: null, where: "North Street", sinceWhen: null, severity: null } }),
        ticket({ aiFacts: { what: null, where: "North Street", sinceWhen: null, severity: null } }),
        ticket({ ward: "uthiramerur" }), // no facts.where -> uses ward label
      ],
    };
    const s = computeClusterStats(input);
    // "North Street" collapses to one; the ward-derived label adds a second.
    expect(s.distinctLocalities).toContain("North Street");
    expect(s.distinctLocalities.length).toBe(2);
  });

  it("flags severity only on risky cues (English + Tamil)", () => {
    const input: ClusterInput = {
      category: "electricity",
      ward: null,
      tickets: [
        ticket({ aiFacts: { what: null, where: null, sinceWhen: null, severity: "live wire, danger to children" } }),
        ticket({ aiFacts: { what: null, where: null, sinceWhen: null, severity: "ஆபத்தானது" } }),
        ticket({ aiFacts: { what: null, where: null, sinceWhen: null, severity: "routine inconvenience" } }),
      ],
    };
    const s = computeClusterStats(input);
    expect(s.severityFlagCount).toBe(2);
  });
});

describe("deterministicBrief — the LLM-free fallback sentence", () => {
  it("states only true figures and never invents", () => {
    const input: ClusterInput = {
      category: "water",
      ward: null,
      tickets: [
        ticket({ createdAt: daysAgo(8), aiFacts: { what: null, where: "A St", sinceWhen: null, severity: "danger" } }),
        ticket({ createdAt: daysAgo(1), aiFacts: { what: null, where: "B St", sinceWhen: null, severity: null } }),
      ],
    };
    const brief = deterministicBrief(input, computeClusterStats(input));
    expect(brief).toContain("2");
    expect(brief).toContain("2 localities");
    expect(brief).toContain("8 days open");
    expect(brief).toContain("1 mention a safety risk");
  });
});

describe("summariseCluster — the gate + fallback contract", () => {
  const base: ClusterInput = {
    category: "water",
    ward: null,
    tickets: [ticket(), ticket()],
  };

  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllEnvs());

  it("returns null and never constructs the client when the gate is off", async () => {
    const r = await summariseCluster(base);
    expect(r).toBeNull();
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("returns null when COPILOT=1 but no API key is set", async () => {
    vi.stubEnv("COPILOT", "1");
    const r = await summariseCluster(base);
    expect(r).toBeNull();
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("returns the model's brief plus the deterministic stats when enabled", async () => {
    vi.stubEnv("COPILOT", "1");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generateContent.mockResolvedValue({ text: "தண்ணீர் பிரச்சினை\nWater issue across the area." });

    const r = await summariseCluster(base);
    expect(r).not.toBeNull();
    expect(r!.brief).toContain("Water issue");
    expect(r!.stats.reportCount).toBe(2);
    expect(generateContent).toHaveBeenCalledOnce();
  });

  it("falls back to null (not a throw) when the model errors", async () => {
    vi.stubEnv("COPILOT", "1");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generateContent.mockRejectedValue(new Error("429 RESOURCE_EXHAUSTED"));

    const r = await summariseCluster(base);
    expect(r).toBeNull();
  });

  it("returns null on an empty model response", async () => {
    vi.stubEnv("COPILOT", "1");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generateContent.mockResolvedValue({ text: "" });

    const r = await summariseCluster(base);
    expect(r).toBeNull();
  });

  it("strips a code fence the model may wrap the brief in", async () => {
    vi.stubEnv("COPILOT", "1");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generateContent.mockResolvedValue({ text: "```\nBrief body here.\n```" });

    const r = await summariseCluster(base);
    expect(r!.brief).toBe("Brief body here.");
  });
});
