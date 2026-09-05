import { describe, it, expect } from "vitest";
import { computePriority, byPriority, type Priority } from "@/lib/priority";
import type { ClusterTicket } from "@/lib/copilot";

// Priority rank is a deterministic re-order of the staffer queue. These tests pin
// the ordering intent so the weights can be tuned later without silently flipping
// which grievance leads the board: a life-safety signal outranks any amount of
// volume/age, and among ordinary issues breadth + staleness decide.

// `daysAgo` builds a ticket whose age is N days, with optional urgency/severity.
function ticket(daysAgo: number, extra: Partial<ClusterTicket> = {}): ClusterTicket {
  return {
    createdAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000),
    ...extra,
  };
}

// Full GrievanceFacts with only `severity` set (the field priority reads).
const sev = (severity: string) => ({ what: null, where: null, sinceWhen: null, severity });

describe("computePriority", () => {
  it("ranks a genuine emergency above a large, stale, non-urgent cluster", () => {
    const emergency = computePriority({
      category: "electricity",
      ward: "ward_1",
      urgency: "urgent",
      tickets: [ticket(0)],
    });
    const bigStale = computePriority({
      category: "water",
      ward: "ward_1",
      urgency: "normal",
      tickets: Array.from({ length: 20 }, () => ticket(10)),
    });
    expect(emergency.score).toBeGreaterThan(bigStale.score);
    expect(emergency.tier).toBe("critical");
  });

  it("treats an extracted safety-risk mention as critical even when not marked urgent", () => {
    const p = computePriority({
      category: "electricity",
      ward: "ward_1",
      urgency: "normal",
      tickets: [ticket(1, { aiFacts: sev("live wire hazard, danger to children") })],
    });
    expect(p.tier).toBe("critical");
    expect(p.reasons).toContain("1 safety mention");
  });

  it("ranks a bigger cluster above a smaller one of the same age", () => {
    const big = computePriority({
      category: "water",
      ward: "ward_1",
      urgency: "normal",
      tickets: Array.from({ length: 10 }, () => ticket(2)),
    });
    const small = computePriority({
      category: "water",
      ward: "ward_1",
      urgency: "normal",
      tickets: [ticket(2)],
    });
    expect(big.score).toBeGreaterThan(small.score);
    expect(big.tier).toBe("high"); // >=5 reports
    expect(small.tier).toBe("normal");
  });

  it("ranks an older issue above a newer one of the same size", () => {
    const old = computePriority({
      category: "roads",
      ward: "ward_1",
      urgency: "normal",
      tickets: [ticket(9)],
    });
    const fresh = computePriority({
      category: "roads",
      ward: "ward_1",
      urgency: "normal",
      tickets: [ticket(0)],
    });
    expect(old.score).toBeGreaterThan(fresh.score);
    expect(old.tier).toBe("high"); // >=7d
  });

  it("caps soft severity mentions so they cannot rival a real emergency", () => {
    const manySoft = computePriority({
      category: "drainage",
      ward: "ward_1",
      urgency: "normal",
      tickets: Array.from({ length: 6 }, () =>
        ticket(1, { aiFacts: sev("risk of overflow") }),
      ),
    });
    const oneUrgent = computePriority({
      category: "drainage",
      ward: "ward_1",
      urgency: "urgent",
      tickets: [ticket(0)],
    });
    // Six "risk" mentions are capped at 3 → 60 severity pts + small volume; a
    // single true emergency (100) must still win.
    expect(oneUrgent.score).toBeGreaterThan(manySoft.score);
  });

  it("a quiet single fresh report is normal tier with a low score", () => {
    const p = computePriority({
      category: "certificates",
      ward: "ward_1",
      urgency: "normal",
      tickets: [ticket(0)],
    });
    expect(p.tier).toBe("normal");
    expect(p.reasons).toEqual([]); // nothing noteworthy to explain
  });
});

describe("byPriority comparator", () => {
  it("sorts higher score first, oldest-first on ties", () => {
    const now = Date.now();
    const mk = (score: number, ageDays: number) => ({
      priority: { score, tier: "normal", reasons: [] } as Priority,
      createdAt: new Date(now - ageDays * 86_400_000),
    });
    const rows = [mk(10, 1), mk(100, 0), mk(10, 5)];
    rows.sort(byPriority);
    expect(rows.map((r) => r.priority!.score)).toEqual([100, 10, 10]);
    // Among the two score-10 rows, the older (5d) comes before the newer (1d).
    expect(rows[1].createdAt.getTime()).toBeLessThan(rows[2].createdAt.getTime());
  });

  it("treats a missing priority as score 0", () => {
    const now = Date.now();
    const withP = { priority: { score: 5, tier: "normal", reasons: [] } as Priority, createdAt: new Date(now) };
    const without = { createdAt: new Date(now) };
    expect(byPriority(without, withP)).toBeGreaterThan(0); // withP sorts first
  });
});
