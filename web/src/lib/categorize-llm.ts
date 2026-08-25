// Semantic intake (A1) — the "brain" behind the keyword categoriser.
//
// One LLM call reads the raw Tamil / Tanglish / voice-transcript grievance and
// returns a category + urgency it *understands*, rather than substring-matching
// keywords (categorize.ts). It also returns a one-line summary and extracted
// facts; those are computed now but NOT persisted yet — the columns land in the
// follow-up PR, so this file already produces them to keep that change pure
// plumbing.
//
// This drops in behind categorize()'s signature: prepareGrievance() calls
// categorizeSmart() instead of categorize(), and everything downstream is
// unchanged. Two hard rules make it safe to ship live:
//   1. It is OFF unless INTAKE_LLM=1 AND a real GEMINI_API_KEY is set
//      (config.intakeLlmEnabled). Offline dev, the simulator, and the unit
//      tests therefore never touch the network — they get the keyword result.
//   2. ANY failure — gate off, missing key, timeout, network error, bad JSON,
//      unknown category — falls back to the deterministic keyword categorize().
//      The classifier can only ever *improve* on the fallback, never break it.
//
// Provider-agnostic on purpose: Gemini for the prototype, Claude planned for the
// real version. Only the client + the call in callGemini() change; the seam, the
// validation, and the fallback stay. See docs/ideas/give-the-bot-a-brain.md.

import { GoogleGenAI } from "@google/genai";
import { categorize, type Categorization } from "@/lib/categorize";
import type { GrievanceFacts } from "@/db/schema";
import {
  CATEGORY_KEYS,
  URGENCIES,
  type CategoryKey,
  type Urgency,
} from "@/lib/reference";
import {
  geminiConfig,
  geminiApiKey,
  intakeLlmEnabled,
  INTAKE_LLM_TIMEOUT_MS,
} from "@/lib/config";

// The keyword categoriser returns { category, urgency }. The LLM returns that
// plus a summary and extracted facts. `source` records which path produced the
// result so the accuracy harness (follow-up PR) and logs can tell them apart.
export interface SmartCategorization extends Categorization {
  summary: string | null; // one-line, Tamil first then English — staff triage aid
  facts: GrievanceFacts | null; // what / where / since-when / severity, best-effort
  // F4 part 2: the model's read on whether this is a life-safety EMERGENCY (route
  // to 108/112, no ticket). Only ACTED ON when safetyLlmEnabled(); always false on
  // the keyword path. OR-combined with the keyword matcher in intake.
  emergency: boolean;
  source: "llm" | "keyword";
}

const SYSTEM_INSTRUCTION = `You classify civic grievance messages sent by citizens to an Indian elected representative's office over WhatsApp. Messages are in Tamil, Tanglish (Tamil in Roman letters), English, or a mix, and may be rough voice-note transcriptions.

Return ONLY a JSON object with these exact keys:
- "category": one of ${CATEGORY_KEYS.join(", ")}. Pick the single best civic category. Use "other" only when none of the specific categories fit.
- "urgency": "urgent" ONLY when the message describes a genuine, immediate danger to life or safety — a live/exposed electrical wire, an open manhole or drain someone could fall into, a collapse or accident-prone hazard, fire, or similar. A routine civic complaint is "normal" even when it is a serious inconvenience: no water, water shortage, dirty or overflowing sewage/drainage, a pothole, a power cut, a pending certificate or pension. When unsure, choose "normal" — staff escalate; do not over-flag.
- "summary": one short line describing the grievance, Tamil first then English (max ~120 chars). Null if the message has no real grievance content.
- "facts": an object with keys "what", "where", "sinceWhen", "severity", each a short string or null. Extract only what the message actually states; do not invent.
- "emergency": true ONLY when the message describes a genuine, immediate threat to a HUMAN LIFE happening NOW that needs emergency services (108/100/101/112) rather than a civic complaint — a medical emergency (someone collapsed, unconscious, bleeding, not breathing, chest pain, drowning, snakebite), violence or assault, a fire with people at risk, or an accident with injuries. This is NOT the same as "urgent": a dangerous but unattended civic hazard (an exposed live wire, an open drain/manhole, an accident-prone junction) is "urgent" and still a normal grievance — set "emergency" to false for it unless a person is in immediate danger right now. When in doubt, false.

Judge by meaning, not keywords. Do not add commentary. Output the JSON object and nothing else.`;

// Public entry point. Returns a keyword result immediately when the gate is off
// or on any failure; otherwise the LLM's understanding. Never throws.
export async function categorizeSmart(
  text: string | null | undefined,
): Promise<SmartCategorization> {
  const keyword = fromKeyword(text);

  const body = (text ?? "").trim();
  // Nothing to classify, or the feature is off — keep the cheap deterministic path.
  if (!body || !intakeLlmEnabled()) return keyword;

  try {
    const raw = await withTimeout(callGemini(body), INTAKE_LLM_TIMEOUT_MS);
    const parsed = parseAndValidate(raw);
    return parsed ?? keyword;
  } catch (err) {
    // Timeout, network error, quota, malformed response — all non-fatal. The
    // citizen already has their receipt; a wrong-model day just means the
    // dashboard category is keyword-quality until the model recovers.
    console.error("[intake] LLM categorise failed, using keyword fallback:", err);
    return keyword;
  }
}

// --- internals -----------------------------------------------------------

function fromKeyword(text: string | null | undefined): SmartCategorization {
  const { category, urgency } = categorize(text);
  return { category, urgency, summary: null, facts: null, emergency: false, source: "keyword" };
}

async function callGemini(body: string): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: geminiApiKey() });
  const response = await ai.models.generateContent({
    model: geminiConfig.model,
    contents: body,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      temperature: 0, // classification wants determinism, not creativity
    },
  });
  const out = response.text;
  if (!out) throw new Error("empty response from model");
  return out;
}

// Parse the model's JSON and clamp every field to a known-safe value. An unknown
// category becomes "other", a bad urgency becomes "normal" — the model can never
// write a value the rest of the app doesn't understand. Returns null if the
// output isn't usable JSON at all, so the caller falls back to keyword.
function parseAndValidate(raw: string): SmartCategorization | null {
  let obj: unknown;
  try {
    obj = JSON.parse(stripCodeFence(raw));
  } catch {
    return null;
  }
  if (!obj || typeof obj !== "object") return null;
  const o = obj as Record<string, unknown>;

  const category: CategoryKey =
    typeof o.category === "string" && (CATEGORY_KEYS as string[]).includes(o.category)
      ? (o.category as CategoryKey)
      : "other";
  const urgency: Urgency =
    typeof o.urgency === "string" && (URGENCIES as readonly string[]).includes(o.urgency)
      ? (o.urgency as Urgency)
      : "normal";

  return {
    category,
    urgency,
    summary: shortString(o.summary, 200),
    facts: parseFacts(o.facts),
    emergency: o.emergency === true, // only the explicit boolean true counts
    source: "llm",
  };
}

function parseFacts(v: unknown): GrievanceFacts | null {
  if (!v || typeof v !== "object") return null;
  const f = v as Record<string, unknown>;
  return {
    what: shortString(f.what, 200),
    where: shortString(f.where, 200),
    sinceWhen: shortString(f.sinceWhen, 200),
    severity: shortString(f.severity, 200),
  };
}

function shortString(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
}

// Models sometimes wrap JSON in ```json … ``` despite the mime type; tolerate it.
function stripCodeFence(s: string): string {
  const t = s.trim();
  if (!t.startsWith("```")) return t;
  return t.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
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
