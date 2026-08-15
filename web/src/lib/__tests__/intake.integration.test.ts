import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { makeTestDb, type TestDbHandle, type TestDb } from "./helpers/test-db";
import {
  citizens,
  issues,
  tickets,
  statusEvents,
  outboundMessages,
} from "@/db/schema";
import type { NormalizedInbound } from "@/lib/whatsapp/types";

// Integration test for the intake orchestrator — the trusted core both the Meta
// webhook and the offline simulator call. It fans across every seam (ASR, media,
// dedup, sendText), all of which have offline paths when no env is set, so the
// whole pipeline runs against a hermetic PGlite DB (never live Supabase). We
// assert the branch taken AND the resulting DB state (tickets, issues, events,
// outbound rows).

const holder = vi.hoisted(() => ({ db: undefined as unknown as TestDb }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
  get client() {
    return undefined;
  },
}));

import { handleInbound } from "@/lib/intake";

let h: TestDbHandle;
let seq = 0;

beforeEach(async () => {
  h = await makeTestDb();
  holder.db = h.db;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await h.close();
});

// --- inbound factories ---------------------------------------------------

function base(from: string, kind: NormalizedInbound["kind"]): NormalizedInbound {
  return { messageId: `m-${seq++}`, from, timestamp: new Date(), kind };
}
const textMsg = (
  from: string,
  text: string,
  extra: Partial<NormalizedInbound> = {},
): NormalizedInbound => ({ ...base(from, "text"), text, ...extra });

const voiceMsg = (
  from: string,
  opts: {
    simulated?: NormalizedInbound["simulated"];
    durationSeconds?: number;
  } = {},
): NormalizedInbound => ({
  ...base(from, "voice"),
  media: { id: `vid-${seq}`, mimeType: "audio/ogg", durationSeconds: opts.durationSeconds },
  simulated: opts.simulated,
});

const imageMsg = (from: string, caption?: string): NormalizedInbound => ({
  ...base(from, "image"),
  text: caption,
  media: { id: `img-${seq}`, mimeType: "image/jpeg" },
});

const unsupportedMsg = (from: string, type: string): NormalizedInbound => ({
  ...base(from, "unsupported"),
  unsupportedType: type,
});

const interactiveMsg = (from: string, replyId: string): NormalizedInbound => ({
  ...base(from, "interactive"),
  interactiveReplyId: replyId,
  interactiveReplyTitle: replyId,
});

// --- query helpers -------------------------------------------------------

const allTickets = () => h.db.select().from(tickets);
const allIssues = () => h.db.select().from(issues);
const ticketByCode = async (code: string) =>
  (await h.db.select().from(tickets).where(eq(tickets.referenceCode, code)))[0];
const outboundByTemplate = async (key: string) =>
  (await h.db.select().from(outboundMessages)).filter((m) => m.templateKey === key);
const citizenByPhone = async (phone: string) =>
  (await h.db.select().from(citizens).where(eq(citizens.phoneE164, phone)))[0];

describe("handleInbound — text grievance", () => {
  it("creates a ticket, its Issue, a first StatusEvent, and sends a confirmation", async () => {
    const out = await handleInbound(textMsg("+919810000001", "தண்ணீர் மூணு நாளா வரலை"));

    expect(out).toMatchObject({
      action: "created",
      category: "water",
      urgency: "normal",
      needsReview: false,
      folded: false,
    });
    if (out.action !== "created") throw new Error("unreachable");

    const ticket = await ticketByCode(out.referenceCode);
    expect(ticket).toBeDefined();
    expect(ticket.rawText).toContain("தண்ணீர்");
    expect(await allIssues()).toHaveLength(1);

    const events = await h.db.select().from(statusEvents);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ fromStatus: null, toStatus: "received" });

    // Confirmation is logged to the ticket; the first-contact greeting is not
    // (it has no ticketId by design).
    expect(await outboundByTemplate("confirmation")).toHaveLength(1);
    expect(await outboundByTemplate("greeting")).toHaveLength(0);
  });

  it("folds a second same-category+ward report into the first via the real dedup path", async () => {
    const first = await handleInbound(
      textMsg("+919810000001", "தண்ணீர் வரலை", { ward: "ward_1" }),
    );
    expect(first.action === "created" && first.folded).toBe(false);

    const second = await handleInbound(
      textMsg("+919810000002", "குடிநீர் பிரச்சனை", { ward: "ward_1" }),
    );

    expect(second).toMatchObject({ action: "created", folded: true });
    // Two tickets, but the second's singleton Issue was folded away → one Issue.
    expect(await allTickets()).toHaveLength(2);
    const remaining = await allIssues();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].reportCount).toBe(2);
  });
});

describe("handleInbound — locality auto-detect", () => {
  it("sets the ward from a village named in the message text", async () => {
    const out = await handleInbound(
      textMsg("+919810000001", "கோலிவாக்கத்துல தண்ணீர் வரலை"),
    );
    if (out.action !== "created") throw new Error("unreachable");
    const ticket = await ticketByCode(out.referenceCode);
    expect(ticket.ward).toBe("kolivakkam");
    // the Issue carries the same locality so warded dedup can fire
    const [issue] = await allIssues();
    expect(issue.ward).toBe("kolivakkam");
  });

  it("leaves the ward null when no locality is named", async () => {
    const out = await handleInbound(textMsg("+919810000002", "தண்ணீர் வரலை ரொம்ப நாளா"));
    if (out.action !== "created") throw new Error("unreachable");
    const ticket = await ticketByCode(out.referenceCode);
    expect(ticket.ward).toBeNull();
  });

  it("auto-detected localities let two reports fold via the real dedup path", async () => {
    const first = await handleInbound(
      textMsg("+919810000001", "கோலிவாக்கத்துல தண்ணீர் வரலை"),
    );
    expect(first.action === "created" && first.folded).toBe(false);
    const second = await handleInbound(
      textMsg("+919810000002", "கோலிவாக்கம் குடிநீர் பிரச்சனை"),
    );
    expect(second).toMatchObject({ action: "created", folded: true });
    expect(await allTickets()).toHaveLength(2);
    expect(await allIssues()).toHaveLength(1);
  });
});

describe("handleInbound — locality fallback (LOCALITY_FALLBACK on)", () => {
  const P = "+919810000009";

  it("does NOT ask for locality when the flag is off (default)", async () => {
    const out = await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    if (out.action !== "created") throw new Error("unreachable");
    expect(await outboundByTemplate("locality_ask")).toHaveLength(0);
    expect((await citizenByPhone(P)).awaitingLocalityTicketId).toBeNull();
  });

  it("asks for locality and sets awaiting state when none is detected", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    const out = await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    if (out.action !== "created") throw new Error("unreachable");
    const ticket = await ticketByCode(out.referenceCode);
    expect(await outboundByTemplate("locality_ask")).toHaveLength(1);
    expect((await citizenByPhone(P)).awaitingLocalityTicketId).toBe(ticket.id);
    // Receipt is the SHORT variant (no "forward to check" line) — that line moves
    // to the closing message so the last bubble is the forwardable one.
    expect(await outboundByTemplate("confirmation_short")).toHaveLength(1);
    expect(await outboundByTemplate("confirmation")).toHaveLength(0);
    const [receipt] = await outboundByTemplate("confirmation_short");
    expect(receipt.renderedBody).not.toContain("forward");
  });

  it("auto-detected locality uses the full receipt and does not ask", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    const out = await handleInbound(textMsg(P, "கோலிவாக்கம் தண்ணீர் வரலை"));
    if (out.action !== "created") throw new Error("unreachable");
    expect((await ticketByCode(out.referenceCode)).ward).toBe("kolivakkam");
    // full receipt (carries the forward line, is the last message), no question
    const [receipt] = await outboundByTemplate("confirmation");
    expect(receipt.renderedBody).toContain("forward");
    expect(await outboundByTemplate("confirmation_short")).toHaveLength(0);
    expect(await outboundByTemplate("locality_ask")).toHaveLength(0);
  });

  it("resolves a typed answer: sets ward on ticket+issue, confirms, clears awaiting", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    const created = await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    if (created.action !== "created") throw new Error("unreachable");

    const ans = await handleInbound(textMsg(P, "கோலிவாக்கம்"));
    expect(ans).toMatchObject({ action: "locality_set", localityId: "kolivakkam" });

    const ticket = await ticketByCode(created.referenceCode);
    expect(ticket.ward).toBe("kolivakkam");
    const [issue] = await allIssues();
    expect(issue.ward).toBe("kolivakkam");
    // The closer carries the ticket code + the forward-to-check instruction, so
    // this last message is the one the citizen forwards to check status.
    const [saved] = await outboundByTemplate("locality_saved");
    expect(saved.renderedBody).toContain(created.referenceCode);
    expect(saved.renderedBody).toContain("forward");
    expect((await citizenByPhone(P)).awaitingLocalityTicketId).toBeNull();
  });

  it("accepts a tapped list row (interactive reply) as the answer", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    const created = await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    if (created.action !== "created") throw new Error("unreachable");

    const ans = await handleInbound(interactiveMsg(P, "uthiramerur"));
    expect(ans).toMatchObject({ action: "locality_set", localityId: "uthiramerur" });
    expect((await ticketByCode(created.referenceCode)).ward).toBe("uthiramerur");
  });

  it("offers a tap-list and keeps awaiting when the typed name is ambiguous", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    const ans = await handleInbound(textMsg(P, "kav"));
    expect(ans).toMatchObject({ action: "locality_choosing" });
    expect(await outboundByTemplate("locality_choose")).toHaveLength(1);
    // still awaiting the tap
    expect((await citizenByPhone(P)).awaitingLocalityTicketId).not.toBeNull();
  });

  it("gives up gracefully on an unrecognised answer and clears awaiting", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    const ans = await handleInbound(textMsg(P, "zzqq nowhere xyz"));
    expect(ans).toMatchObject({ action: "locality_unresolved" });
    expect(await outboundByTemplate("locality_not_found")).toHaveLength(1);
    expect((await citizenByPhone(P)).awaitingLocalityTicketId).toBeNull();
  });

  it("a resolved answer folds a second same-locality report via dedup", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    // first citizen: locality-less water ticket, then answers Kolivakkam
    await handleInbound(textMsg("+919810000001", "தண்ணீர் வரலை"));
    await handleInbound(textMsg("+919810000001", "கோலிவாக்கம்"));
    // second citizen: same, answers Kolivakkam -> should fold into the first
    await handleInbound(textMsg("+919810000002", "குடிநீர் பிரச்சனை"));
    const second = await handleInbound(textMsg("+919810000002", "கோலிவாக்கம்"));
    expect(second.action).toBe("locality_set");
    expect(await allTickets()).toHaveLength(2);
    expect(await allIssues()).toHaveLength(1); // folded
  });

  it("reuses a known locality on a later grievance instead of re-asking", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    // First grievance: locality-less, then the citizen answers Kolivakkam.
    const first = await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    if (first.action !== "created") throw new Error("unreachable");
    await handleInbound(textMsg(P, "கோலிவாக்கம்"));
    expect((await citizenByPhone(P)).awaitingLocalityTicketId).toBeNull();
    // Resolve it so the next message is a NEW ticket, not a follow-up attach.
    await h.db
      .update(tickets)
      .set({ status: "resolved" })
      .where(eq(tickets.referenceCode, first.referenceCode));

    // Second grievance, still no locality named — but we know theirs now, so it
    // is reused: full receipt, no locality question, awaiting stays clear.
    const before = await outboundByTemplate("locality_ask");
    const second = await handleInbound(textMsg(P, "கரன்ட் இல்லை"));
    if (second.action !== "created") throw new Error("unreachable");
    expect((await ticketByCode(second.referenceCode)).ward).toBe("kolivakkam");
    expect(await outboundByTemplate("locality_ask")).toHaveLength(before.length);
    expect((await citizenByPhone(P)).awaitingLocalityTicketId).toBeNull();
    const receipt = (await outboundByTemplate("confirmation")).at(-1)!;
    expect(receipt.renderedBody).toContain("forward");
  });
});

describe("handleInbound — status check (creates no ticket)", () => {
  it("answers a known code with its status and does not create a ticket", async () => {
    const created = await handleInbound(textMsg("+919810000001", "தண்ணீர் வரலை"));
    if (created.action !== "created") throw new Error("unreachable");
    const before = (await allTickets()).length;

    // The citizen forwards their confirmation back (code embedded in text).
    const out = await handleInbound(
      textMsg("+919810000009", `என் எண்: ${created.referenceCode}`),
    );

    expect(out).toEqual({
      action: "status_replied",
      referenceCode: created.referenceCode,
      status: "received",
    });
    expect(await allTickets()).toHaveLength(before); // no new ticket
    expect(await outboundByTemplate("status_check_result")).toHaveLength(1);
  });

  it("replies not-found for an unknown code and creates no ticket", async () => {
    const out = await handleInbound(textMsg("+919810000001", "TN-9999"));
    expect(out).toEqual({ action: "status_not_found", referenceCode: "TN-9999" });
    expect(await allTickets()).toHaveLength(0);
  });
});

describe("handleInbound — follow-up attach vs new ticket", () => {
  it("attaches a same-number follow-up to the open ticket instead of creating a new one", async () => {
    const created = await handleInbound(textMsg("+919810000001", "ரோட்டுல பள்ளம்"));
    if (created.action !== "created") throw new Error("unreachable");

    const out = await handleInbound(textMsg("+919810000001", "இன்னும் மோசமாகிடுச்சு"));

    expect(out).toEqual({ action: "attached", referenceCode: created.referenceCode });
    expect(await allTickets()).toHaveLength(1);
    const ticket = await ticketByCode(created.referenceCode);
    expect(ticket.rawText).toContain("இன்னும்"); // note appended
    expect(await outboundByTemplate("follow_up_attached")).toHaveLength(1);
  });

  it("starts a fresh ticket when the previous one is already resolved", async () => {
    const created = await handleInbound(textMsg("+919810000001", "ரோட்டுல பள்ளம்"));
    if (created.action !== "created") throw new Error("unreachable");
    // Resolve the ticket (a reply after this is a NEW problem, not a follow-up).
    await h.db
      .update(tickets)
      .set({ status: "resolved" })
      .where(eq(tickets.referenceCode, created.referenceCode));

    const out = await handleInbound(textMsg("+919810000001", "வேற ஒரு பிரச்சனை"));

    expect(out.action).toBe("created");
    expect(await allTickets()).toHaveLength(2);
  });
});

describe("handleInbound — no-ticket outcomes", () => {
  it("refuses unsupported media with no ticket", async () => {
    const out = await handleInbound(unsupportedMsg("+919810000001", "document"));
    expect(out).toEqual({ action: "rejected", unsupportedType: "document" });
    expect(await allTickets()).toHaveLength(0);
  });

  it("routes a text emergency to emergency services with no ticket", async () => {
    const out = await handleInbound(
      textMsg("+919810000001", "ரத்தம் வருது ஆம்புலன்ஸ் அனுப்புங்க"),
    );
    expect(out).toEqual({ action: "emergency" });
    expect(await allTickets()).toHaveLength(0);
  });

  it("nudges a bare greeting as non_grievance with no ticket", async () => {
    const out = await handleInbound(textMsg("+919810000001", "வணக்கம்"));
    expect(out).toEqual({ action: "non_grievance" });
    expect(await allTickets()).toHaveLength(0);
    // The notice is recorded so a repeat sender isn't pinged again this hour.
    const [c] = await h.db.select().from(citizens);
    expect(c.lastNoticeAt).not.toBeNull();
  });

  it("refuses a non-allowlisted number when the demo gate is on", async () => {
    vi.stubEnv("DEMO_ALLOWLIST", "+919999999999"); // some OTHER number
    const out = await handleInbound(textMsg("+919810000001", "தண்ணீர் வரலை"));
    expect(out).toEqual({ action: "demo_refused" });
    expect(await allTickets()).toHaveLength(0);
  });

  it("lets an allowlisted number through the demo gate to create a ticket", async () => {
    vi.stubEnv("DEMO_ALLOWLIST", "+919810000001");
    const out = await handleInbound(textMsg("+919810000001", "தண்ணீர் வரலை"));
    expect(out.action).toBe("created");
    expect(await allTickets()).toHaveLength(1);
  });
});

describe("handleInbound — voice", () => {
  it("transcribes a simulated voice note into a categorised ticket", async () => {
    const out = await handleInbound(
      voiceMsg("+919810000001", {
        simulated: { transcript: "தண்ணீர் மூணு நாளா வரலை", confidence: 0.9, language: "ta" },
      }),
    );

    expect(out).toMatchObject({
      action: "created",
      category: "water",
      needsReview: false,
      truncated: false,
    });
    if (out.action !== "created") throw new Error("unreachable");
    const ticket = await ticketByCode(out.referenceCode);
    expect(ticket.transcript).toContain("தண்ணீர்");
    expect(ticket.asrConfidence).toBe(0.9);
    expect(ticket.audioUrl).toMatch(/^stub:\/\/audio\//); // offline media stub
  });

  it("flags low-confidence transcription for review", async () => {
    const out = await handleInbound(
      voiceMsg("+919810000001", {
        simulated: { transcript: "ஏதோ சத்தம்", confidence: 0.3, language: "ta" },
      }),
    );
    expect(out.action === "created" && out.needsReview).toBe(true);
  });

  it("flags a voice note longer than the max as truncated and needs-review", async () => {
    const out = await handleInbound(
      voiceMsg("+919810000001", {
        durationSeconds: 200,
        simulated: { transcript: "நீண்ட புகார்", confidence: 0.95, language: "ta" },
      }),
    );
    expect(out).toMatchObject({ action: "created", truncated: true, needsReview: true });
  });

  it("still creates a ticket for a voice note with no transcript hint (needs review)", async () => {
    const out = await handleInbound(voiceMsg("+919810000001", {}));
    expect(out).toMatchObject({ action: "created", category: "other", needsReview: true });
    if (out.action !== "created") throw new Error("unreachable");
    const ticket = await ticketByCode(out.referenceCode);
    expect(ticket.asrConfidence).toBe(0);
  });
});

describe("handleInbound — image", () => {
  it("treats a bare photo as an Other needs-review ticket", async () => {
    const out = await handleInbound(imageMsg("+919810000001"));
    expect(out).toMatchObject({ action: "created", category: "other", needsReview: true });
  });

  it("categorises a captioned photo like text", async () => {
    const out = await handleInbound(imageMsg("+919810000001", "தெரு விளக்கு எரியலை"));
    expect(out).toMatchObject({
      action: "created",
      category: "electricity",
      needsReview: false,
    });
  });
});
