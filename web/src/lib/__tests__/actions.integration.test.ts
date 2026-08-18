import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { makeTestDb, type TestDbHandle, type TestDb } from "./helpers/test-db";
import {
  citizens,
  issues,
  tickets,
  statusEvents,
  outboundMessages,
  pendingIntakes,
} from "@/db/schema";

// Integration test for the staff server actions — the riskiest surfaces in the
// product: merge (a bad merge sends someone else's updates to the wrong citizen)
// and its safety net, split. Run against a hermetic PGlite DB (never live
// Supabase). Three non-DB seams are mocked: next/cache (revalidatePath is a
// request-scope no-op here), @/lib/auth (toggleable so we can test the auth
// guard), and the offline sendText path persists outbound rows for canned reply.

const holder = vi.hoisted(() => ({ db: undefined as unknown as TestDb }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
  get client() {
    return undefined;
  },
}));

const authState = vi.hoisted(() => ({ authed: true }));
vi.mock("@/lib/auth", () => ({
  isAuthed: async () => authState.authed,
  signOut: async () => {},
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import {
  setIssueStatus,
  setIssueLocality,
  locatePendingIntake,
  mergeIssues,
  splitTicket,
  correctTranscript,
  sendCannedReply,
  mergeCandidates,
} from "@/lib/actions";

let h: TestDbHandle;
let refSeq = 7000;
let phoneSeq = 0;

beforeEach(async () => {
  h = await makeTestDb();
  holder.db = h.db;
  authState.authed = true;
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await h.close();
});

async function seedCitizen(): Promise<string> {
  const [c] = await h.db
    .insert(citizens)
    .values({ phoneE164: `+9192000${String(phoneSeq++).padStart(5, "0")}` })
    .returning();
  return c.id;
}

async function addIssue(o: {
  category?: string;
  ward?: string | null;
  status?: string;
  urgency?: string;
  reportCount?: number;
}) {
  const [issue] = await h.db
    .insert(issues)
    .values({
      category: o.category ?? "water",
      ward: o.ward ?? "ward_1",
      summary: "issue",
      status: o.status ?? "received",
      urgency: o.urgency ?? "normal",
      reportCount: o.reportCount ?? 1,
    })
    .returning();
  return issue;
}

async function addTicket(
  citizenId: string,
  issueId: string,
  o: {
    category?: string;
    ward?: string | null;
    status?: string;
    urgency?: string;
    transcript?: string | null;
    rawText?: string | null;
    needsReview?: boolean;
    audioUrl?: string | null;
  } = {},
) {
  const [ticket] = await h.db
    .insert(tickets)
    .values({
      referenceCode: `TN-${refSeq++}`,
      citizenId,
      issueId,
      category: o.category ?? "water",
      ward: o.ward ?? "ward_1",
      status: o.status ?? "received",
      urgency: o.urgency ?? "normal",
      transcript: o.transcript ?? null,
      rawText: o.rawText ?? null,
      needsReview: o.needsReview ?? false,
      audioUrl: o.audioUrl ?? null,
    })
    .returning();
  return ticket;
}

const getIssue = async (id: string) =>
  (await h.db.select().from(issues).where(eq(issues.id, id)))[0];
const getTicket = async (id: string) =>
  (await h.db.select().from(tickets).where(eq(tickets.id, id)))[0];
const allIssues = () => h.db.select().from(issues);

describe("setIssueLocality", () => {
  it("sets a valid gazetteer locality on the issue and all its tickets", async () => {
    const c = await seedCitizen();
    const issue = await addIssue({ ward: null });
    const t1 = await addTicket(c, issue.id, { ward: null });
    const t2 = await addTicket(c, issue.id, { ward: null });

    const res = await setIssueLocality(issue.id, "kolivakkam");
    expect(res.ok).toBe(true);
    expect((await getIssue(issue.id)).ward).toBe("kolivakkam");
    expect((await getTicket(t1.id)).ward).toBe("kolivakkam");
    expect((await getTicket(t2.id)).ward).toBe("kolivakkam");
  });

  it("rejects an unknown locality id without mutating the issue", async () => {
    const c = await seedCitizen();
    const issue = await addIssue({ ward: "ward_1" });
    await addTicket(c, issue.id, { ward: "ward_1" });
    const res = await setIssueLocality(issue.id, "not-a-real-village");
    expect(res.ok).toBe(false);
    expect((await getIssue(issue.id)).ward).toBe("ward_1"); // unchanged
  });

  it("refuses when not authenticated", async () => {
    authState.authed = false;
    await expect(setIssueLocality("x", "kolivakkam")).rejects.toThrow();
  });
});

describe("locatePendingIntake", () => {
  async function seedPending(citizenId: string) {
    const [row] = await h.db
      .insert(pendingIntakes)
      .values({
        citizenId,
        kind: "text",
        rawText: "தண்ணீர் வரலை",
        category: "water",
        urgency: "normal",
      })
      .returning();
    await h.db
      .update(citizens)
      .set({ awaitingPendingIntakeId: row.id })
      .where(eq(citizens.id, citizenId));
    return row;
  }

  it("mints the located ticket, clears the pending row + awaiting flag, notifies the citizen", async () => {
    const c = await seedCitizen();
    const p = await seedPending(c);

    const res = await locatePendingIntake(p.id, "kolivakkam");
    expect(res.ok).toBe(true);
    expect(res.referenceCode).toBeTruthy();

    const [ticket] = await h.db
      .select()
      .from(tickets)
      .where(eq(tickets.referenceCode, res.referenceCode!));
    expect(ticket.ward).toBe("kolivakkam");
    expect(ticket.category).toBe("water");
    // Pending row consumed, awaiting flag cleared.
    expect(await h.db.select().from(pendingIntakes)).toHaveLength(0);
    expect((await h.db.select().from(citizens).where(eq(citizens.id, c)))[0].awaitingPendingIntakeId).toBeNull();
    // The citizen finally gets their confirmation (TN).
    const confirmations = (await h.db.select().from(outboundMessages)).filter(
      (m) => m.templateKey === "confirmation",
    );
    expect(confirmations).toHaveLength(1);
    expect(confirmations[0].renderedBody).toContain(res.referenceCode!);
  });

  it("rejects an unknown locality without minting a ticket", async () => {
    const c = await seedCitizen();
    const p = await seedPending(c);
    const res = await locatePendingIntake(p.id, "not-a-real-village");
    expect(res.ok).toBe(false);
    expect(await h.db.select().from(tickets)).toHaveLength(0);
    expect(await h.db.select().from(pendingIntakes)).toHaveLength(1); // untouched
  });

  it("refuses when not authenticated", async () => {
    authState.authed = false;
    await expect(locatePendingIntake("x", "kolivakkam")).rejects.toThrow();
  });
});

describe("mergeIssues", () => {
  it("moves the secondary's tickets onto the primary, deletes the secondary, and recounts", async () => {
    const c = await seedCitizen();
    const primary = await addIssue({ status: "in_progress", reportCount: 2 });
    await addTicket(c, primary.id, { status: "in_progress" });
    await addTicket(c, primary.id, { status: "in_progress" });
    const secondary = await addIssue({ status: "received", reportCount: 1 });
    const moved = await addTicket(c, secondary.id, { status: "received" });

    const res = await mergeIssues(primary.id, secondary.id);

    expect(res).toEqual({ ok: true });
    expect((await getTicket(moved.id)).issueId).toBe(primary.id);
    // The moved ticket adopts the primary's status.
    expect((await getTicket(moved.id)).status).toBe("in_progress");
    expect((await getIssue(primary.id)).reportCount).toBe(3);
    expect(await getIssue(secondary.id)).toBeUndefined();
  });

  it("keeps the merged issue urgent when either side was urgent", async () => {
    const c = await seedCitizen();
    const primary = await addIssue({ urgency: "normal" });
    await addTicket(c, primary.id);
    const secondary = await addIssue({ urgency: "urgent" });
    await addTicket(c, secondary.id, { urgency: "urgent" });

    await mergeIssues(primary.id, secondary.id);

    expect((await getIssue(primary.id)).urgency).toBe("urgent");
  });

  it("rejects merging an issue into itself", async () => {
    const issue = await addIssue({});
    expect(await mergeIssues(issue.id, issue.id)).toEqual({
      ok: false,
      error: "Pick two different issues.",
    });
  });

  it("throws when an issue does not exist", async () => {
    const primary = await addIssue({});
    await expect(
      mergeIssues(primary.id, "00000000-0000-0000-0000-000000000000"),
    ).rejects.toThrow("Issue not found");
  });

  it("refuses when not authorised", async () => {
    authState.authed = false;
    const a = await addIssue({});
    const b = await addIssue({});
    await expect(mergeIssues(a.id, b.id)).rejects.toThrow("Not authorised");
  });
});

describe("splitTicket", () => {
  it("pulls a ticket into its own Issue with a fresh StatusEvent and recomputes the parent", async () => {
    const c = await seedCitizen();
    const parent = await addIssue({ status: "in_progress", reportCount: 3 });
    const keep1 = await addTicket(c, parent.id, { status: "in_progress" });
    await addTicket(c, parent.id, { status: "in_progress" });
    const split = await addTicket(c, parent.id, {
      status: "in_progress",
      rawText: "distinct problem",
    });

    const res = await splitTicket(split.id);

    expect(res).toEqual({ ok: true });
    const moved = await getTicket(split.id);
    expect(moved.issueId).not.toBe(parent.id);
    // New issue adopts the ticket's status; parent drops to 2.
    const newIssue = await getIssue(moved.issueId!);
    expect(newIssue.status).toBe("in_progress");
    expect(newIssue.reportCount).toBe(1);
    expect((await getIssue(parent.id)).reportCount).toBe(2);
    // A first StatusEvent is logged on the new issue.
    const events = await h.db
      .select()
      .from(statusEvents)
      .where(eq(statusEvents.issueId, newIssue.id));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ fromStatus: null, toStatus: "in_progress" });
    // The other tickets are untouched.
    expect((await getTicket(keep1.id)).issueId).toBe(parent.id);
  });

  it("deletes the parent Issue when the split empties it", async () => {
    const c = await seedCitizen();
    const parent = await addIssue({ reportCount: 1 });
    const only = await addTicket(c, parent.id);

    await splitTicket(only.id);

    expect(await getIssue(parent.id)).toBeUndefined();
    // Exactly one issue remains: the newly-split one.
    expect(await allIssues()).toHaveLength(1);
  });

  it("recomputes the parent's urgency down when the urgent ticket leaves", async () => {
    const c = await seedCitizen();
    const parent = await addIssue({ urgency: "urgent", reportCount: 2 });
    await addTicket(c, parent.id, { urgency: "normal" });
    const urgent = await addTicket(c, parent.id, { urgency: "urgent" });

    await splitTicket(urgent.id);

    expect((await getIssue(parent.id)).urgency).toBe("normal");
  });

  it("throws when the ticket does not exist", async () => {
    await expect(
      splitTicket("00000000-0000-0000-0000-000000000000"),
    ).rejects.toThrow("Ticket not found");
  });
});

describe("correctTranscript", () => {
  it("updates the transcript, flags it edited, clears needs_review, and never touches audio", async () => {
    const c = await seedCitizen();
    const issue = await addIssue({});
    const ticket = await addTicket(c, issue.id, {
      needsReview: true,
      transcript: "garbled",
      audioUrl: "stub://audio/TN-7000.ogg",
    });

    const res = await correctTranscript(ticket.id, "  தண்ணீர் வரலை  ");

    expect(res).toEqual({ ok: true });
    const updated = await getTicket(ticket.id);
    expect(updated.transcript).toBe("தண்ணீர் வரலை"); // trimmed
    expect(updated.transcriptEdited).toBe(true);
    expect(updated.needsReview).toBe(false);
    expect(updated.audioUrl).toBe("stub://audio/TN-7000.ogg"); // recording is the record
  });

  it("rejects an empty transcript without changing anything", async () => {
    const c = await seedCitizen();
    const issue = await addIssue({});
    const ticket = await addTicket(c, issue.id, {
      needsReview: true,
      transcript: "garbled",
    });

    const res = await correctTranscript(ticket.id, "   ");

    expect(res).toEqual({ ok: false, error: "Transcript cannot be empty." });
    expect((await getTicket(ticket.id)).needsReview).toBe(true); // unchanged
  });
});

describe("sendCannedReply", () => {
  it("sends a fixed reply to the ticket's citizen and logs it under the template key", async () => {
    const c = await seedCitizen();
    const issue = await addIssue({});
    const ticket = await addTicket(c, issue.id);

    const res = await sendCannedReply(ticket.id, "reply_acknowledged");

    expect(res).toEqual({ ok: true });
    const logged = (await h.db.select().from(outboundMessages)).filter(
      (m) => m.ticketId === ticket.id,
    );
    expect(logged).toHaveLength(1);
    expect(logged[0].templateKey).toBe("reply_acknowledged");
    expect(logged[0].renderedBody.length).toBeGreaterThan(0);
  });

  it("rejects an unknown reply key and sends nothing", async () => {
    const c = await seedCitizen();
    const issue = await addIssue({});
    const ticket = await addTicket(c, issue.id);

    const res = await sendCannedReply(ticket.id, "reply_freeform");

    expect(res).toEqual({ ok: false, error: "Unknown reply." });
    expect(await h.db.select().from(outboundMessages)).toHaveLength(0);
  });

  it("reports a missing ticket", async () => {
    const res = await sendCannedReply(
      "00000000-0000-0000-0000-000000000000",
      "reply_acknowledged",
    );
    expect(res).toEqual({ ok: false, error: "Ticket not found." });
  });
});

describe("setIssueStatus (action wrapper)", () => {
  it("delegates to the status core and returns ok for an authed staffer", async () => {
    const c = await seedCitizen();
    const issue = await addIssue({ status: "received" });
    await addTicket(c, issue.id);

    const res = await setIssueStatus(issue.id, "in_progress");

    expect(res.ok).toBe(true);
    expect((await getIssue(issue.id)).status).toBe("in_progress");
  });

  it("refuses when not authorised", async () => {
    authState.authed = false;
    const issue = await addIssue({});
    await expect(setIssueStatus(issue.id, "in_progress")).rejects.toThrow(
      "Not authorised",
    );
  });
});

describe("mergeCandidates", () => {
  it("returns same-category issues across any ward, excluding the source", async () => {
    const source = await addIssue({ category: "water", ward: "ward_1" });
    const sameCatOtherWard = await addIssue({ category: "water", ward: "ward_2" });
    await addIssue({ category: "roads", ward: "ward_1" }); // different category

    const candidates = await mergeCandidates(source.id);

    expect(candidates.map((i) => i.id)).toEqual([sameCatOtherWard.id]);
  });

  it("returns an empty list for a missing source", async () => {
    expect(
      await mergeCandidates("00000000-0000-0000-0000-000000000000"),
    ).toEqual([]);
  });
});
