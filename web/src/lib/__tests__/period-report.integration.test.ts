import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { makeTestDb, type TestDbHandle, type TestDb } from "./helpers/test-db";
import { citizens, issues, tickets, statusEvents } from "@/db/schema";

// Tests for the Reports credit brief (docs/ideas/reports-mla-brief.md).
//
// Two halves:
//  1. periodRange() — the IST window math. Pure, no DB; the riskiest part, since
//     it turns "this week / last month" into UTC instants across day, month and
//     year boundaries, in IST (UTC+5:30) not the server's UTC. Time is frozen
//     with fake timers so every window is deterministic.
//  2. getPeriodReport() — the per-window counting, against a hermetic PGlite DB.
//
// queries.ts imports `db` from @/db (which connects on import), so we mock it —
// the holder feeds getPeriodReport a fresh PGlite instance; periodRange never
// touches it. Only Date is faked (not setTimeout), so PGlite's async I/O runs.

const holder = vi.hoisted(() => ({ db: undefined as unknown as TestDb }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
  get client() {
    return undefined;
  },
}));

// Imported AFTER the mock so they bind to the mocked @/db.
import { periodRange, getPeriodReport } from "@/lib/queries";

const iso = (s: string) => new Date(s).toISOString();

// -- periodRange: the IST window math ---------------------------------------

describe("periodRange (IST window math)", () => {
  afterEach(() => vi.useRealTimers());

  function freeze(nowUtc: string) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(nowUtc));
  }

  it("this week is the Mon–Sun window in IST, as UTC instants", () => {
    // Wed 19 Aug 2026, 11:30 IST.
    freeze("2026-08-19T06:00:00.000Z");
    const r = periodRange("this_week");
    expect(r.label).toBe("This week");
    // Mon 17 Aug 00:00 IST = 16 Aug 18:30 UTC; end = +7 days.
    expect(r.start.toISOString()).toBe(iso("2026-08-16T18:30:00.000Z"));
    expect(r.end.toISOString()).toBe(iso("2026-08-23T18:30:00.000Z"));
    expect(r.end.getTime() - r.start.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it("Sunday still belongs to the week that started the prior Monday", () => {
    // Sun 23 Aug 2026, 11:30 IST — the last day of the same Mon–Sun week.
    freeze("2026-08-23T06:00:00.000Z");
    const r = periodRange("this_week");
    expect(r.start.toISOString()).toBe(iso("2026-08-16T18:30:00.000Z"));
    expect(r.end.toISOString()).toBe(iso("2026-08-23T18:30:00.000Z"));
  });

  it("uses the IST date, not UTC, near midnight (this is the whole point)", () => {
    // 16 Aug 20:00 UTC is still Sunday in UTC, but 17 Aug 01:30 (Monday) in IST.
    // The week must anchor to the IST Monday (17 Aug), NOT the UTC Sunday's week.
    freeze("2026-08-16T20:00:00.000Z");
    const r = periodRange("this_week");
    expect(r.start.toISOString()).toBe(iso("2026-08-16T18:30:00.000Z")); // Mon 17 IST
    expect(r.end.toISOString()).toBe(iso("2026-08-23T18:30:00.000Z"));
  });

  it("last week is contiguous with, and just before, this week", () => {
    freeze("2026-08-19T06:00:00.000Z");
    const tw = periodRange("this_week");
    const lw = periodRange("last_week");
    expect(lw.label).toBe("Last week");
    expect(lw.end.toISOString()).toBe(tw.start.toISOString()); // no gap, no overlap
    expect(lw.start.toISOString()).toBe(iso("2026-08-09T18:30:00.000Z"));
    expect(lw.end.getTime() - lw.start.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it("this month / last month are IST calendar months, contiguous", () => {
    freeze("2026-08-19T06:00:00.000Z");
    const tm = periodRange("this_month");
    const lm = periodRange("last_month");
    // Aug: [1 Aug 00:00 IST, 1 Sep 00:00 IST) → UTC 31 Jul 18:30 … 31 Aug 18:30.
    expect(tm.start.toISOString()).toBe(iso("2026-07-31T18:30:00.000Z"));
    expect(tm.end.toISOString()).toBe(iso("2026-08-31T18:30:00.000Z"));
    // Jul: [1 Jul 00:00 IST, 1 Aug 00:00 IST).
    expect(lm.start.toISOString()).toBe(iso("2026-06-30T18:30:00.000Z"));
    expect(lm.end.toISOString()).toBe(tm.start.toISOString()); // contiguous
  });

  it("month uses the IST date near midnight (July→August rollover)", () => {
    // 31 Jul 20:00 UTC = 1 Aug 01:30 IST → "this month" is August, not July.
    freeze("2026-07-31T20:00:00.000Z");
    const tm = periodRange("this_month");
    expect(tm.start.toISOString()).toBe(iso("2026-07-31T18:30:00.000Z")); // 1 Aug IST
    expect(tm.end.toISOString()).toBe(iso("2026-08-31T18:30:00.000Z"));
  });

  it("last month underflows the year correctly (Jan → prior Dec)", () => {
    // 15 Jan 2026, 11:30 IST → last month is December 2025.
    freeze("2026-01-15T06:00:00.000Z");
    const lm = periodRange("last_month");
    expect(lm.start.toISOString()).toBe(iso("2025-11-30T18:30:00.000Z")); // 1 Dec 2025 IST
    expect(lm.end.toISOString()).toBe(iso("2025-12-31T18:30:00.000Z")); // 1 Jan 2026 IST
  });
});

// -- getPeriodReport: per-window counting -----------------------------------

describe("getPeriodReport (per-window counting)", () => {
  let h: TestDbHandle;
  let refSeq = 5000;
  let phoneSeq = 0;

  beforeEach(async () => {
    h = await makeTestDb();
    holder.db = h.db;
    // Wed 19 Aug 2026 → this_week = [16 Aug 18:30Z, 23 Aug 18:30Z).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-08-19T06:00:00.000Z"));
  });
  afterEach(async () => {
    vi.useRealTimers();
    await h.close();
  });

  async function seedCitizen(): Promise<string> {
    const [c] = await h.db
      .insert(citizens)
      .values({ phoneE164: `+9190000${String(phoneSeq++).padStart(5, "0")}` })
      .returning();
    return c.id;
  }

  async function addIssue(o: {
    category: string;
    ward?: string | null;
    createdAt: Date;
    reportCount?: number;
  }): Promise<string> {
    const [i] = await h.db
      .insert(issues)
      .values({
        category: o.category,
        ward: o.ward ?? null,
        summary: `${o.category} issue`,
        reportCount: o.reportCount ?? 1,
        createdAt: o.createdAt,
        statusChangedAt: o.createdAt,
      })
      .returning();
    return i.id;
  }

  async function addTicket(o: {
    issueId: string;
    category: string;
    ward?: string | null;
    createdAt: Date;
  }) {
    const citizenId = await seedCitizen();
    await h.db.insert(tickets).values({
      referenceCode: `TN-${refSeq++}`,
      citizenId,
      issueId: o.issueId,
      category: o.category,
      ward: o.ward ?? null,
      createdAt: o.createdAt,
      statusChangedAt: o.createdAt,
    });
  }

  async function addEvent(o: { issueId: string; toStatus: string; createdAt: Date }) {
    await h.db.insert(statusEvents).values({
      issueId: o.issueId,
      toStatus: o.toStatus,
      changedBy: "staff",
      createdAt: o.createdAt,
    });
  }

  const inWin = new Date("2026-08-18T00:00:00.000Z"); // inside this_week
  const inWin2 = new Date("2026-08-19T02:00:00.000Z");
  const inWin3 = new Date("2026-08-20T00:00:00.000Z");
  const before = new Date("2026-08-01T00:00:00.000Z"); // before this_week

  it("counts received, new issues, folded duplicates, acted, resolved, loudest", async () => {
    // Issue A: opened IN the window, two window reports (uthiramerur).
    const a = await addIssue({ category: "water", ward: "uthiramerur", createdAt: inWin });
    await addTicket({ issueId: a, category: "water", ward: "uthiramerur", createdAt: inWin });
    await addTicket({ issueId: a, category: "water", ward: "uthiramerur", createdAt: inWin2 });
    // Issue B: opened BEFORE the window; one late duplicate report lands IN it,
    // and one original report sits before it (must NOT count).
    const b = await addIssue({ category: "roads", ward: "kavanthandalam", createdAt: before });
    await addTicket({ issueId: b, category: "roads", ward: "kavanthandalam", createdAt: inWin3 });
    await addTicket({ issueId: b, category: "roads", ward: "kavanthandalam", createdAt: before });

    // Events: B first-moved and A resolved inside the window; a 'received' event
    // (never counts as "acted"); an out-of-window resolve on A (must not count).
    await addEvent({ issueId: b, toStatus: "in_progress", createdAt: inWin });
    await addEvent({ issueId: a, toStatus: "resolved", createdAt: inWin2 });
    await addEvent({ issueId: b, toStatus: "received", createdAt: inWin });
    await addEvent({ issueId: a, toStatus: "resolved", createdAt: before });

    const r = await getPeriodReport("this_week");

    expect(r.received).toBe(3); // t1, t2 (A) + t3 (B duplicate) — t4 excluded
    expect(r.newIssues).toBe(1); // only A opened in the window
    expect(r.duplicatesFolded).toBe(2); // 3 − 1
    expect(r.resolved).toBe(1); // A resolved in window (distinct)
    expect(r.actedOn).toBe(2); // A + B moved off received; 'received' event ignored
    expect(r.localityCount).toBe(2);
    expect(r.topLocalities).toEqual([
      { key: "uthiramerur", reports: 2 },
      { key: "kavanthandalam", reports: 1 },
    ]);
    expect(r.loudestCluster).toEqual({
      category: "water",
      summary: "water issue",
      reports: 2,
    });
  });

  it("a quiet window returns zeros, empty localities and no loudest cluster", async () => {
    const a = await addIssue({ category: "water", ward: "uthiramerur", createdAt: inWin });
    await addTicket({ issueId: a, category: "water", ward: "uthiramerur", createdAt: inWin });

    const r = await getPeriodReport("last_month"); // July — nothing there
    expect(r.received).toBe(0);
    expect(r.newIssues).toBe(0);
    expect(r.duplicatesFolded).toBe(0);
    expect(r.resolved).toBe(0);
    expect(r.actedOn).toBe(0);
    expect(r.localityCount).toBe(0);
    expect(r.topLocalities).toEqual([]);
    expect(r.loudestCluster).toBeNull();
  });
});
