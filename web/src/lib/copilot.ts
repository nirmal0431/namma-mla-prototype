// Staffer copilot (Direction B) — the cluster brief.
//
// A cluster is a deduplicated Issue with N linked tickets (e.g. 42 "no water"
// reports). A1 already gave every ticket an ai_summary + ai_facts; this file
// SYNTHESISES the pile into one short bilingual paragraph a staffer can read at
// a glance, instead of scrolling 42 rows. It is read-only and never sent to a
// citizen — a triage aid, like the per-ticket AiRead panel.
//
// The discipline that makes it trustworthy in front of an MLA: every NUMBER in
// the brief (how many reports, how many localities, days open, severity flags)
// is computed HERE, deterministically, from the rows. The model is handed those
// fixed figures and asked only to PHRASE them — it can never invent a count.
// This mirrors the Reports one-liner, which for the same reason uses no LLM at
// all; here we allow the model in purely for fluent bilingual prose around
// numbers it did not choose.
//
// Safe-to-ship, same rules as categorize-llm.ts:
//   1. OFF unless COPILOT=1 AND a real GEMINI_API_KEY is set (copilotEnabled()).
//      Offline dev, the simulator, and the unit tests never touch the network.
//   2. ANY failure — gate off, missing key, timeout, bad response — returns
//      null; the caller keeps showing the per-ticket AI reads already on screen.
//      It never throws and never blocks triage.
//
// Provider-agnostic like intake: Gemini for the prototype, Claude planned for
// the real version — only callGemini() changes. See docs/ideas/staffer-copilot.md.

import { GoogleGenAI } from "@google/genai";
import type { GrievanceFacts } from "@/db/schema";
import { categoryLabel, wardLabel, ageInDays } from "@/lib/reference";
import {
  geminiConfig,
  geminiApiKey,
  copilotEnabled,
  COPILOT_TIMEOUT_MS,
} from "@/lib/config";

// The minimal shape of a ticket the summariser needs. A subset of TicketRow so
// callers (and tests) don't have to build a whole DB row.
export interface ClusterTicket {
  aiSummary?: string | null;
  aiFacts?: GrievanceFacts | null;
  rawText?: string | null;
  transcript?: string | null;
  urgency?: string | null;
  ward?: string | null;
  createdAt: Date;
}

export interface ClusterInput {
  category: string;
  ward: string | null;
  tickets: ClusterTicket[];
}

// Hard facts about a cluster, computed deterministically from its tickets. These
// are the numbers the model is NOT allowed to change — it only phrases them.
export interface ClusterStats {
  reportCount: number;
  distinctLocalities: string[]; // human labels, deduped
  oldestDays: number;
  newestDays: number;
  urgentCount: number;
  severityFlagCount: number; // tickets whose facts.severity reads as risky
}

// Words in an extracted `severity` fact that mean "this one could hurt someone".
// Kept deliberately small and explicit — a heuristic count, staff-overridable,
// never the sole basis of an action. English + Tamil danger cues.
const SEVERITY_CUES = [
  "danger",
  "urgent",
  "risk",
  "hazard",
  "severe",
  "emergency",
  "elderly",
  "child",
  "hospital",
  "injur",
  "ஆபத்",
  "அபாய",
  "அவசர",
  "மோசம",
];

// --- deterministic layer -------------------------------------------------

export function computeClusterStats(input: ClusterInput): ClusterStats {
  const { tickets } = input;
  const localities = new Set<string>();
  let oldestDays = 0;
  let newestDays = Number.POSITIVE_INFINITY;
  let urgentCount = 0;
  let severityFlagCount = 0;

  for (const t of tickets) {
    const age = ageInDays(t.createdAt);
    if (age > oldestDays) oldestDays = age;
    if (age < newestDays) newestDays = age;

    if (t.urgency === "urgent") urgentCount += 1;

    // Prefer the LLM-extracted `where`; fall back to the ticket's own ward.
    const where = t.aiFacts?.where?.trim() || (t.ward ? wardLabel(t.ward).en : null);
    if (where) localities.add(where);

    const sev = t.aiFacts?.severity?.toLowerCase() ?? "";
    if (sev && SEVERITY_CUES.some((c) => sev.includes(c))) severityFlagCount += 1;
  }

  return {
    reportCount: tickets.length,
    distinctLocalities: [...localities],
    oldestDays,
    newestDays: Number.isFinite(newestDays) ? newestDays : oldestDays,
    urgentCount,
    severityFlagCount,
  };
}

// A deterministic, LLM-free brief. This is what a quiet window / gate-off / model
// failure falls back to when the caller still wants *a* line — one true sentence
// built only from the fixed numbers. The dashboard uses it as the last-resort
// text so a brief is never a lie even with no model in the loop.
export function deterministicBrief(input: ClusterInput, stats: ClusterStats): string {
  const cat = categoryLabel(input.category).en;
  const places =
    stats.distinctLocalities.length > 0
      ? ` across ${stats.distinctLocalities.length} ${
          stats.distinctLocalities.length === 1 ? "locality" : "localities"
        }`
      : "";
  const age =
    stats.oldestDays > 0
      ? `, oldest ${stats.oldestDays} day${stats.oldestDays === 1 ? "" : "s"} open`
      : "";
  const risk =
    stats.severityFlagCount > 0
      ? ` ${stats.severityFlagCount} mention a safety risk.`
      : "";
  return `${stats.reportCount} ${cat.toLowerCase()} report${
    stats.reportCount === 1 ? "" : "s"
  }${places}${age}.${risk}`.trim();
}

// --- model layer ---------------------------------------------------------

// The one public entry point. Returns a synthesised bilingual brief string, or
// null when the gate is off or anything fails (caller falls back). Never throws.
export async function summariseCluster(input: ClusterInput): Promise<{
  brief: string;
  stats: ClusterStats;
} | null> {
  const stats = computeClusterStats(input);
  if (!copilotEnabled()) return null;

  try {
    const raw = await withTimeout(callGemini(input, stats), COPILOT_TIMEOUT_MS);
    const brief = cleanBrief(raw);
    if (!brief) return null;
    return { brief, stats };
  } catch (err) {
    console.error("[copilot] cluster brief failed, no brief shown:", err);
    return null;
  }
}

const SYSTEM_INSTRUCTION = `You write a short internal briefing for the staff of an Indian elected representative's office. They are triaging a CLUSTER of citizen grievances that are all the same underlying problem.

You are given FIXED numbers already computed from the records, and a list of the individual reports (each a short summary and extracted facts, in Tamil/Tanglish/English). Your ONLY job is to phrase a brief around the numbers you are given.

Hard rules:
- NEVER state a count, number of localities, or number of days that differs from the FIXED numbers given. Do not invent figures. If you are unsure, omit the figure rather than guess.
- Write 2 to 3 short lines. Tamil first, then an English line. This is for staff, never sent to a citizen.
- Say what the shared problem is, where it is concentrated, how long it has run, and flag any safety risk mentioned. Be concrete and plain. No greetings, no advice on what to do, no commentary.

Output only the brief text.`;

async function callGemini(input: ClusterInput, stats: ClusterStats): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: geminiApiKey() });

  // Hand the model the fixed figures explicitly so it phrases, not computes.
  const facts = {
    category: categoryLabel(input.category).en,
    reportCount: stats.reportCount,
    localities: stats.distinctLocalities,
    oldestDaysOpen: stats.oldestDays,
    urgentReports: stats.urgentCount,
    reportsMentioningSafetyRisk: stats.severityFlagCount,
  };

  // Cap the number of per-report lines so a 200-ticket cluster can't blow the
  // prompt; the fixed figures above already carry the whole-cluster totals.
  const lines = input.tickets
    .slice(0, 40)
    .map((t, i) => {
      const summary = t.aiSummary?.trim() || t.transcript?.trim() || t.rawText?.trim() || "";
      const f = t.aiFacts;
      const facetBits = f
        ? [f.what, f.where, f.sinceWhen, f.severity].filter(Boolean).join(" · ")
        : "";
      return `${i + 1}. ${summary}${facetBits ? ` [${facetBits}]` : ""}`.trim();
    })
    .filter((l) => l.length > 2)
    .join("\n");

  const contents = `FIXED FIGURES (do not contradict):\n${JSON.stringify(
    facts,
    null,
    2,
  )}\n\nINDIVIDUAL REPORTS:\n${lines || "(no per-report text available)"}`;

  const response = await ai.models.generateContent({
    model: geminiConfig.model,
    contents,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.2, // a little fluency, but stay close to the facts
    },
  });
  const out = response.text;
  if (!out) throw new Error("empty response from model");
  return out;
}

function cleanBrief(raw: string): string | null {
  const t = raw
    .trim()
    .replace(/^```(?:\w+)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  return t ? t.slice(0, 800) : null;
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
