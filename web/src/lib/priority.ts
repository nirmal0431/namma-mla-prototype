// Priority rank (docs/ideas/semantic-sense-making.md — the surviving AI win
// after semantic dedup was shown unnecessary; see the memory note).
//
// A lone staffer's scarcest resource is attention. Today the board sorts
// urgent-first then oldest-first — a two-level sort that can't tell a lone
// 9-day-old complaint from a 40-report cluster with a live-wire safety mention.
// This computes ONE transparent priority score per issue so the queue leads
// with what actually matters most.
//
// DISCIPLINE (same as copilot / reports): the score is 100% DETERMINISTIC — no
// LLM call. The "AI read of severity" it uses was ALREADY written onto each
// ticket by A1 (aiFacts.severity); this only does explainable arithmetic over
// figures already on the rows. Reusing computeClusterStats() means the severity
// detection is the exact same, already-unit-tested logic as the cluster brief.
//
// Every issue also carries its `reasons` — the human-readable factors behind its
// score — so the ranking is never a black box a staffer has to trust blindly.

import { computeClusterStats, type ClusterInput } from "@/lib/copilot";

export type PriorityTier = "critical" | "high" | "normal";

export interface Priority {
  score: number;
  tier: PriorityTier;
  reasons: string[]; // e.g. ["Emergency flag", "2 safety mentions", "40 reports", "9d open"]
}

// Weights. Named + commented so the ranking is auditable, not magic numbers.
// A genuine danger-to-life (urgent) must top everything; a safety mention in the
// extracted facts is next; then breadth (how many people) and staleness (age).
const W_URGENT = 100; // the emergency floor — outranks any amount of volume/age
const W_SEVERITY = 20; // per ticket whose facts.severity reads as risky (capped)
const W_REPORT = 3; // per linked report — breadth of impact
const W_AGE = 2; // per day the oldest report has waited — staleness
const SEVERITY_CAP = 3; // don't let many soft "risk" mentions rival a real emergency

export interface PriorityInput extends ClusterInput {
  urgency?: string | null; // the issue-level urgency (max of constituent tickets)
}

export function computePriority(input: PriorityInput): Priority {
  const s = computeClusterStats(input);
  const urgent = input.urgency === "urgent" || s.urgentCount > 0;
  const cappedSeverity = Math.min(s.severityFlagCount, SEVERITY_CAP);

  const score =
    (urgent ? W_URGENT : 0) +
    cappedSeverity * W_SEVERITY +
    s.reportCount * W_REPORT +
    s.oldestDays * W_AGE;

  const reasons: string[] = [];
  if (urgent) reasons.push("Emergency flag");
  if (s.severityFlagCount > 0) {
    reasons.push(
      `${s.severityFlagCount} safety mention${s.severityFlagCount === 1 ? "" : "s"}`,
    );
  }
  if (s.reportCount > 1) reasons.push(`${s.reportCount} reports`);
  if (s.oldestDays > 0) {
    reasons.push(`${s.oldestDays}d open`);
  }

  // Tier drives the badge. Critical = a life/safety signal is present; High =
  // broad or stale enough to jump the queue; Normal = the long tail.
  const tier: PriorityTier =
    urgent || s.severityFlagCount > 0
      ? "critical"
      : s.reportCount >= 5 || s.oldestDays >= 7
        ? "high"
        : "normal";

  return { score, tier, reasons };
}

// Comparator: higher score first, then oldest-first as the stable tie-break (the
// same secondary key the pre-priority sort used, so ties behave predictably).
export function byPriority(
  a: { priority?: Priority; createdAt: Date },
  b: { priority?: Priority; createdAt: Date },
): number {
  const as = a.priority?.score ?? 0;
  const bs = b.priority?.score ?? 0;
  if (as !== bs) return bs - as;
  return a.createdAt.getTime() - b.createdAt.getTime();
}
