import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { makeTestDb, type TestDbHandle, type TestDb } from "./helpers/test-db";
import {
  citizens,
  issues,
  tickets,
  statusEvents,
  outboundMessages,
} from "@/db/schema";
import { STATUS_UPDATE_RATE_LIMIT_MS } from "@/lib/config";

// Integration test for the Phase 4 status-change core + auto status-update
// fan-out. applyIssueStatus writes across issues/tickets/status_events and then
// notifies every linked citizen through sendText. With no WhatsApp env set,
// sendText runs its OFFLINE path — which still logs an outbound_messages row to
// `db`. We point `db` at a fresh hermetic PGlite per test (never live Supabase),
// so the fan-out and the one-per-ticket-per-hour rate limit are asserted for
// real against those rows.

const holder = vi.hoisted(() => ({ db: undefined as unknown as TestDb }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
  get client() {
    return undefined;
  },
}));

// Imported after the mock so status.ts (and the whatsapp client it pulls in)
// bind to the mocked @/db.
import { applyIssueStatus } from "@/lib/status";

let h: TestDbHandle;
let refSeq = 5000;
let phoneSeq = 0;

beforeEach(async () => {
  h = await makeTestDb();
  holder.db = h.db;
  // Silence the offline "[whatsapp:offline] -> …" send logging.
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await h.close();
});

async function seedCitizen(): Promise<string> {
  const [c] = await h.db
    .insert(citizens)
    .values({ phoneE164: `+9191000${String(phoneSeq++).padStart(5, "0")}` })
    .returning();
  return c.id;
}

async function addIssue(o: {
  category?: string;
  ward?: string | null;
  status?: string;
}) {
  const [issue] = await h.db
    .insert(issues)
    .values({
      category: o.category ?? "water",
      ward: o.ward ?? "ward_1",
      summary: "issue under test",
      status: o.status ?? "received",
    })
    .returning();
  return issue;
}

async function addTicket(citizenId: string, issueId: string, status = "received") {
  const [ticket] = await h.db
    .insert(tickets)
    .values({
      referenceCode: `TN-${refSeq++}`,
      citizenId,
      issueId,
      category: "water",
      ward: "ward_1",
      status,
    })
    .returning();
  return ticket;
}

// Build an Issue linked to one ticket per citizen phone (the fan-out targets).
async function issueWith(citizenCount: number, status = "received") {
  const issue = await addIssue({ status });
  const ticketIds: string[] = [];
  for (let i = 0; i < citizenCount; i++) {
    const c = await seedCitizen();
    ticketIds.push((await addTicket(c, issue.id, status)).id);
  }
  return { issue, ticketIds };
}

const statusEventsFor = (issueId: string) =>
  h.db.select().from(statusEvents).where(eq(statusEvents.issueId, issueId));
const outboundFor = (ticketId: string) =>
  h.db
    .select()
    .from(outboundMessages)
    .where(
      and(
        eq(outboundMessages.ticketId, ticketId),
        eq(outboundMessages.templateKey, "status_update"),
      ),
    );
const getIssue = async (id: string) =>
  (await h.db.select().from(issues).where(eq(issues.id, id)))[0];
const getTicket = async (id: string) =>
  (await h.db.select().from(tickets).where(eq(tickets.id, id)))[0];

describe("applyIssueStatus — propagation", () => {
  it("moves the Issue and every linked Ticket, and logs one StatusEvent", async () => {
    const { issue, ticketIds } = await issueWith(2);

    const result = await applyIssueStatus(issue.id, "in_progress", null, "staff");

    expect(result).toEqual({ ok: true, changed: true });
    expect((await getIssue(issue.id)).status).toBe("in_progress");
    for (const id of ticketIds) {
      expect((await getTicket(id)).status).toBe("in_progress");
    }
    const events = await statusEventsFor(issue.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      fromStatus: "received",
      toStatus: "in_progress",
      changedBy: "staff",
    });
  });

  it("records changedBy = system for automated changes", async () => {
    const { issue } = await issueWith(1);
    await applyIssueStatus(issue.id, "resolved", null, "system");
    const [event] = await statusEventsFor(issue.id);
    expect(event.changedBy).toBe("system");
  });
});

describe("applyIssueStatus — fan-out", () => {
  it("sends the fixed status message to every linked citizen, once each", async () => {
    const { issue, ticketIds } = await issueWith(3);

    await applyIssueStatus(issue.id, "in_progress", null, "system");

    for (const id of ticketIds) {
      const msgs = await outboundFor(id);
      expect(msgs).toHaveLength(1);
      expect(msgs[0].deliveryStatus).toBe("sent");
      expect(msgs[0].renderedBody.length).toBeGreaterThan(0);
    }
  });

  it("sends only ONE update to a citizen with several tickets in the cluster (F6)", async () => {
    // One citizen filed twice; both reports landed in the same cluster. A single
    // status change must reach them ONCE, not once per ticket.
    const issue = await addIssue({});
    const citizenId = await seedCitizen();
    const t1 = await addTicket(citizenId, issue.id);
    const t2 = await addTicket(citizenId, issue.id);

    await applyIssueStatus(issue.id, "in_progress", null, "system");

    const total =
      (await outboundFor(t1.id)).length + (await outboundFor(t2.id)).length;
    expect(total).toBe(1);
  });
});

describe("applyIssueStatus — rate limit (one per ticket per hour)", () => {
  it("does not message a ticket twice for two status changes within the hour", async () => {
    const { issue, ticketIds } = await issueWith(1);
    const [ticketId] = ticketIds;

    await applyIssueStatus(issue.id, "in_progress", null, "system"); // sends
    await applyIssueStatus(issue.id, "resolved", null, "system"); // rate-limited

    // Both changes really happened…
    const events = await statusEventsFor(issue.id);
    expect(events).toHaveLength(2);
    expect((await getIssue(issue.id)).status).toBe("resolved");
    // …but only the first produced an outbound message.
    expect(await outboundFor(ticketId)).toHaveLength(1);
  });

  it("sends again once the previous message is older than the window", async () => {
    const { issue, ticketIds } = await issueWith(1);
    const [ticketId] = ticketIds;

    // A prior status_update just outside the rate-limit window.
    await h.db.insert(outboundMessages).values({
      ticketId,
      templateKey: "status_update",
      renderedBody: "stale",
      deliveryStatus: "sent",
      createdAt: new Date(Date.now() - STATUS_UPDATE_RATE_LIMIT_MS - 60_000),
    });

    await applyIssueStatus(issue.id, "in_progress", null, "system");

    // The stale row plus a fresh one.
    expect(await outboundFor(ticketId)).toHaveLength(2);
  });
});

describe("applyIssueStatus — no-op and validation", () => {
  it("is a no-op when re-applying the same non-closed status", async () => {
    const { issue, ticketIds } = await issueWith(1);

    const result = await applyIssueStatus(issue.id, "received", null, "staff");

    expect(result).toEqual({ ok: true, changed: false });
    expect(await statusEventsFor(issue.id)).toHaveLength(0);
    expect(await outboundFor(ticketIds[0])).toHaveLength(0);
  });

  it("rejects an unknown status without writing anything", async () => {
    const { issue } = await issueWith(1);

    const result = await applyIssueStatus(issue.id, "archived", null, "staff");

    expect(result).toEqual({ ok: false, error: "Unknown status", changed: false });
    expect(await statusEventsFor(issue.id)).toHaveLength(0);
  });

  it("requires a valid reason to close with no action", async () => {
    const { issue } = await issueWith(1);

    const missing = await applyIssueStatus(issue.id, "closed_no_action", null, "staff");
    expect(missing).toEqual({
      ok: false,
      error: "A close reason is required.",
      changed: false,
    });

    const bogus = await applyIssueStatus(
      issue.id,
      "closed_no_action",
      "made_up_reason",
      "staff",
    );
    expect(bogus.ok).toBe(false);
    expect(await statusEventsFor(issue.id)).toHaveLength(0);
  });

  it("closes with a valid reason and stamps it on the Issue and Tickets", async () => {
    const { issue, ticketIds } = await issueWith(1);

    const result = await applyIssueStatus(
      issue.id,
      "closed_no_action",
      "not_our_jurisdiction",
      "staff",
    );

    expect(result).toEqual({ ok: true, changed: true });
    const updated = await getIssue(issue.id);
    expect(updated.status).toBe("closed_no_action");
    expect(updated.closeReason).toBe("not_our_jurisdiction");
    expect((await getTicket(ticketIds[0])).closeReason).toBe("not_our_jurisdiction");
    expect(await outboundFor(ticketIds[0])).toHaveLength(1);
  });

  it("throws when the Issue does not exist", async () => {
    const missing = "00000000-0000-0000-0000-000000000000";
    await expect(
      applyIssueStatus(missing, "in_progress", null, "staff"),
    ).rejects.toThrow("Issue not found");
  });
});
