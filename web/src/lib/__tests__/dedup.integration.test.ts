import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { makeTestDb, type TestDbHandle, type TestDb } from "./helpers/test-db";
import { citizens, issues, tickets } from "@/db/schema";

// Integration test for the Phase 4 auto-dedup fold. dedup.ts talks to a real
// database (transactions, ORDER BY, NULL-ward branching), so this runs against a
// hermetic in-memory Postgres (PGlite) with the repo's own migrations — never
// the shared live Supabase. The code-under-test imports `db` from @/db; we mock
// that module to return whichever fresh PGlite instance the current test built.

const holder = vi.hoisted(() => ({ db: undefined as unknown as TestDb }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
  get client() {
    return undefined;
  },
}));

// Imported AFTER the mock is declared so it binds to the mocked @/db.
import { dedupTicket } from "@/lib/dedup";
import { DEDUP_WINDOW_MS } from "@/lib/config";

let h: TestDbHandle;
let refSeq = 3000;
let phoneSeq = 0;

beforeEach(async () => {
  h = await makeTestDb();
  holder.db = h.db;
});
afterEach(async () => {
  await h.close();
});

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

async function seedCitizen(): Promise<string> {
  const [c] = await h.db
    .insert(citizens)
    .values({ phoneE164: `+9190000${String(phoneSeq++).padStart(5, "0")}` })
    .returning();
  return c.id;
}

interface IssueOpts {
  category: string;
  ward?: string | null;
  status?: string;
  urgency?: string;
  createdAt?: Date;
}

// An Issue with `ticketCount` real linked tickets — a genuine cluster, so the
// post-fold recomputed report_count is meaningful (not just a denormalised int).
async function addCluster(
  citizenId: string,
  ticketCount: number,
  o: IssueOpts,
) {
  const [issue] = await h.db
    .insert(issues)
    .values({
      category: o.category,
      ward: o.ward ?? null,
      summary: "cluster",
      status: o.status ?? "received",
      reportCount: ticketCount,
      urgency: o.urgency ?? "normal",
      createdAt: o.createdAt ?? new Date(),
    })
    .returning();
  for (let i = 0; i < ticketCount; i++) {
    await h.db.insert(tickets).values({
      referenceCode: `TN-${refSeq++}`,
      citizenId,
      issueId: issue.id,
      category: o.category,
      ward: o.ward ?? null,
      status: o.status ?? "received",
      urgency: o.urgency ?? "normal",
    });
  }
  return issue;
}

// A freshly-arrived report: its own singleton Issue plus the ticket, exactly as
// intake creates them before dedup runs. dedup must fold the ticket onto a
// parent and drop this singleton.
async function addIncoming(citizenId: string, o: IssueOpts) {
  const [singleton] = await h.db
    .insert(issues)
    .values({
      category: o.category,
      ward: o.ward ?? null,
      summary: "incoming",
      status: "received",
      reportCount: 1,
      urgency: o.urgency ?? "normal",
    })
    .returning();
  const [ticket] = await h.db
    .insert(tickets)
    .values({
      referenceCode: `TN-${refSeq++}`,
      citizenId,
      issueId: singleton.id,
      category: o.category,
      ward: o.ward ?? null,
      status: "received",
      urgency: o.urgency ?? "normal",
    })
    .returning();
  return { ticket, singleton };
}

const getIssue = async (id: string) =>
  (await h.db.select().from(issues).where(eq(issues.id, id)))[0];
const getTicket = async (id: string) =>
  (await h.db.select().from(tickets).where(eq(tickets.id, id)))[0];

describe("dedupTicket — folding", () => {
  it("folds into a matching open cluster, adopts its Issue, and drops the singleton", async () => {
    const citizen = await seedCitizen();
    const parent = await addCluster(citizen, 2, { category: "water", ward: "ward_1" });
    const { ticket, singleton } = await addIncoming(citizen, {
      category: "water",
      ward: "ward_1",
    });

    const result = await dedupTicket(ticket.id);

    expect(result).toEqual({ folded: true, issueId: parent.id });
    expect((await getTicket(ticket.id)).issueId).toBe(parent.id);
    expect((await getIssue(parent.id)).reportCount).toBe(3);
    // The singleton the incoming ticket left behind is deleted.
    expect(await getIssue(singleton.id)).toBeUndefined();
  });

  it("adopts the parent's status rather than keeping the incoming 'received'", async () => {
    const citizen = await seedCitizen();
    const parent = await addCluster(citizen, 1, {
      category: "roads",
      ward: "ward_2",
      status: "in_progress",
    });
    const { ticket } = await addIncoming(citizen, { category: "roads", ward: "ward_2" });

    await dedupTicket(ticket.id);

    expect((await getTicket(ticket.id)).status).toBe("in_progress");
    expect((await getIssue(parent.id)).reportCount).toBe(2);
  });
});

describe("dedupTicket — no match keeps the ticket standalone", () => {
  it("does not fold across different categories", async () => {
    const citizen = await seedCitizen();
    await addCluster(citizen, 2, { category: "water", ward: "ward_1" });
    const { ticket, singleton } = await addIncoming(citizen, {
      category: "roads",
      ward: "ward_1",
    });

    const result = await dedupTicket(ticket.id);

    expect(result).toEqual({ folded: false, issueId: singleton.id });
    expect((await getTicket(ticket.id)).issueId).toBe(singleton.id);
    expect(await getIssue(singleton.id)).toBeDefined();
  });

  it("does not fold across different wards", async () => {
    const citizen = await seedCitizen();
    await addCluster(citizen, 2, { category: "water", ward: "ward_1" });
    const { ticket } = await addIncoming(citizen, { category: "water", ward: "ward_2" });

    expect((await dedupTicket(ticket.id)).folded).toBe(false);
  });

  it("only OPEN issues absorb — a resolved cluster does not", async () => {
    const citizen = await seedCitizen();
    await addCluster(citizen, 2, {
      category: "water",
      ward: "ward_1",
      status: "resolved",
    });
    const { ticket } = await addIncoming(citizen, { category: "water", ward: "ward_1" });

    expect((await dedupTicket(ticket.id)).folded).toBe(false);
  });

  it("does not fold into a cluster older than the 30-day window", async () => {
    const citizen = await seedCitizen();
    const windowDays = DEDUP_WINDOW_MS / (24 * 60 * 60 * 1000);
    await addCluster(citizen, 2, {
      category: "water",
      ward: "ward_1",
      createdAt: daysAgo(windowDays + 1),
    });
    const { ticket } = await addIncoming(citizen, { category: "water", ward: "ward_1" });

    expect((await dedupTicket(ticket.id)).folded).toBe(false);
  });

  it("returns {folded:false, issueId:null} for a ticket that does not exist", async () => {
    const missing = "00000000-0000-0000-0000-000000000000";
    expect(await dedupTicket(missing)).toEqual({ folded: false, issueId: null });
  });
});

describe("dedupTicket — NULL-ward handling", () => {
  it("folds a null-ward ticket into a null-ward cluster (SQL '=' won't match NULL)", async () => {
    const citizen = await seedCitizen();
    const parent = await addCluster(citizen, 2, { category: "water", ward: null });
    const { ticket } = await addIncoming(citizen, { category: "water", ward: null });

    const result = await dedupTicket(ticket.id);

    expect(result).toEqual({ folded: true, issueId: parent.id });
    expect((await getIssue(parent.id)).reportCount).toBe(3);
  });

  it("does not fold a null-ward ticket into a warded cluster", async () => {
    const citizen = await seedCitizen();
    await addCluster(citizen, 2, { category: "water", ward: "ward_1" });
    const { ticket } = await addIncoming(citizen, { category: "water", ward: null });

    expect((await dedupTicket(ticket.id)).folded).toBe(false);
  });

  it("does not fold a warded ticket into a null-ward cluster", async () => {
    const citizen = await seedCitizen();
    await addCluster(citizen, 2, { category: "water", ward: null });
    const { ticket } = await addIncoming(citizen, { category: "water", ward: "ward_1" });

    expect((await dedupTicket(ticket.id)).folded).toBe(false);
  });
});

describe("dedupTicket — choosing among several candidates", () => {
  it("prefers the biggest cluster", async () => {
    const citizen = await seedCitizen();
    const small = await addCluster(citizen, 1, { category: "water", ward: "ward_1" });
    const big = await addCluster(citizen, 3, { category: "water", ward: "ward_1" });
    const { ticket } = await addIncoming(citizen, { category: "water", ward: "ward_1" });

    const result = await dedupTicket(ticket.id);

    expect(result.issueId).toBe(big.id);
    expect((await getIssue(big.id)).reportCount).toBe(4);
    expect((await getIssue(small.id)).reportCount).toBe(1);
  });

  it("breaks a report-count tie by folding into the oldest cluster", async () => {
    const citizen = await seedCitizen();
    const older = await addCluster(citizen, 1, {
      category: "water",
      ward: "ward_1",
      createdAt: daysAgo(5),
    });
    const newer = await addCluster(citizen, 1, {
      category: "water",
      ward: "ward_1",
      createdAt: daysAgo(1),
    });
    const { ticket } = await addIncoming(citizen, { category: "water", ward: "ward_1" });

    const result = await dedupTicket(ticket.id);

    expect(result.issueId).toBe(older.id);
    expect((await getIssue(newer.id)).reportCount).toBe(1);
  });
});

describe("dedupTicket — urgency recompute", () => {
  it("bumps the cluster to urgent when the incoming ticket is urgent", async () => {
    const citizen = await seedCitizen();
    const parent = await addCluster(citizen, 1, {
      category: "water",
      ward: "ward_1",
      urgency: "normal",
    });
    const { ticket } = await addIncoming(citizen, {
      category: "water",
      ward: "ward_1",
      urgency: "urgent",
    });

    await dedupTicket(ticket.id);

    expect((await getIssue(parent.id)).urgency).toBe("urgent");
  });

  it("keeps the cluster urgent when it already had an urgent ticket", async () => {
    const citizen = await seedCitizen();
    const parent = await addCluster(citizen, 1, {
      category: "water",
      ward: "ward_1",
      urgency: "urgent",
    });
    const { ticket } = await addIncoming(citizen, {
      category: "water",
      ward: "ward_1",
      urgency: "normal",
    });

    await dedupTicket(ticket.id);

    expect((await getIssue(parent.id)).urgency).toBe("urgent");
  });
});
