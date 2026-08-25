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
  ticketAttachments,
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

// Mock the Gemini SDK so the LLM paths (semantic intake + the F4.2 emergency
// layer) are testable without the network. Harmless to the offline tests: with
// INTAKE_LLM unset, categorizeSmart short-circuits and never constructs it.
const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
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
const allPending = () => h.db.select().from(pendingIntakes);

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

describe("handleInbound — locality-first ticketing (LOCALITY_FALLBACK on)", () => {
  const P = "+919810000009";

  it("with the flag off, an unlocated grievance still mints a (locality-less) ticket", async () => {
    const out = await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    expect(out.action).toBe("created");
    expect(await allPending()).toHaveLength(0);
    expect((await citizenByPhone(P)).awaitingPendingIntakeId).toBeNull();
  });

  it("holds the grievance pending (NO ticket, NO TN) when it can't be located", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    const out = await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    expect(out.action).toBe("pending_location");
    // No ticket, no issue, no TN yet — the rule: never create a locality-less ticket.
    expect(await allTickets()).toHaveLength(0);
    expect(await allIssues()).toHaveLength(0);
    // Held pending, and the citizen now points at that pending row.
    const pending = await allPending();
    expect(pending).toHaveLength(1);
    expect(pending[0].rawText).toContain("தண்ணீர்");
    expect((await citizenByPhone(P)).awaitingPendingIntakeId).toBe(pending[0].id);
  });

  it("mints the ticket immediately when the locality is auto-detected (no pending step)", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    const out = await handleInbound(textMsg(P, "கோலிவாக்கம் தண்ணீர் வரலை"));
    if (out.action !== "created") throw new Error("unreachable");
    expect((await ticketByCode(out.referenceCode)).ward).toBe("kolivakkam");
    expect(await allPending()).toHaveLength(0);
    // Full receipt, carries the forward-to-check line, no locality question.
    const [receipt] = await outboundByTemplate("confirmation");
    expect(receipt.renderedBody).toContain("Forward");
  });

  it("a typed answer mints the located ticket, confirms with the TN, clears the pending row", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    const held = await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    expect(held.action).toBe("pending_location");

    const ans = await handleInbound(textMsg(P, "கோலிவாக்கம்"));
    if (ans.action !== "created") throw new Error("unreachable");

    const ticket = await ticketByCode(ans.referenceCode);
    expect(ticket.ward).toBe("kolivakkam");
    const [issue] = await allIssues();
    expect(issue.ward).toBe("kolivakkam");
    // The confirmation (minted now) carries the TN + forward-to-check instruction.
    const [receipt] = await outboundByTemplate("confirmation");
    expect(receipt.renderedBody).toContain(ans.referenceCode);
    expect(receipt.renderedBody).toContain("Forward");
    // Pending row consumed, citizen no longer awaiting.
    expect(await allPending()).toHaveLength(0);
    expect((await citizenByPhone(P)).awaitingPendingIntakeId).toBeNull();
  });

  it("accepts a tapped list row (interactive reply) and mints the located ticket", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    const held = await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    expect(held.action).toBe("pending_location");

    const ans = await handleInbound(interactiveMsg(P, "uthiramerur"));
    if (ans.action !== "created") throw new Error("unreachable");
    expect((await ticketByCode(ans.referenceCode)).ward).toBe("uthiramerur");
    expect(await allPending()).toHaveLength(0);
  });

  it("the '__other__' escape row keeps the row pending (no wrong village minted), then a spoken village mints", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    const held = await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    expect(held.action).toBe("pending_location");

    // Tapping "my area isn't here" must NOT mint a ticket — it re-asks and waits.
    const escape = await handleInbound(interactiveMsg(P, "__other__"));
    expect(escape.action).toBe("locality_choosing");
    expect(await allTickets()).toHaveLength(0);
    expect(await allPending()).toHaveLength(1);
    expect((await citizenByPhone(P)).awaitingPendingIntakeId).not.toBeNull();

    // Their spoken/typed village then mints the located ticket as usual.
    const ans = await handleInbound(textMsg(P, "கோலிவாக்கம்"));
    if (ans.action !== "created") throw new Error("unreachable");
    expect((await ticketByCode(ans.referenceCode)).ward).toBe("kolivakkam");
    expect(await allPending()).toHaveLength(0);
    expect((await citizenByPhone(P)).awaitingPendingIntakeId).toBeNull();
  });

  it("offers a tap-list and keeps the row pending when the typed name is ambiguous", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    const ans = await handleInbound(textMsg(P, "kav"));
    expect(ans.action).toBe("locality_choosing");
    // Still no ticket; the pending row survives and the citizen is still awaiting.
    expect(await allTickets()).toHaveLength(0);
    expect(await allPending()).toHaveLength(1);
    expect((await citizenByPhone(P)).awaitingPendingIntakeId).not.toBeNull();
  });

  it("re-offers the tap-list on an unrecognised answer instead of giving up (still waiting, still NO ticket)", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    // One miss must NOT drop the citizen out of answer-mode (the live B-session
    // bug): we re-offer the tap-list and keep waiting so they can tap their area.
    const ans = await handleInbound(textMsg(P, "zzqq nowhere xyz"));
    expect(ans.action).toBe("locality_choosing");
    expect(await allTickets()).toHaveLength(0);
    expect(await allPending()).toHaveLength(1);
    expect((await citizenByPhone(P)).awaitingPendingIntakeId).not.toBeNull();
    // A later correct answer still mints — the pending water grievance is resolved,
    // NOT lost or turned into a junk 'other' ticket.
    const ok = await handleInbound(textMsg(P, "கோலிவாக்கம்"));
    if (ok.action !== "created") throw new Error("unreachable");
    expect((await ticketByCode(ok.referenceCode)).ward).toBe("kolivakkam");
    expect((await ticketByCode(ok.referenceCode)).category).toBe("water");
  });

  it("after MAX_LOCATION_ATTEMPTS misses, hands the pending row to staff and stops waiting (still NO ticket)", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    await handleInbound(textMsg(P, "தண்ணீர் வரலை"));
    // Three unrecognised answers: the first two re-ask, the third gives up.
    expect((await handleInbound(textMsg(P, "zzqq nowhere 1"))).action).toBe("locality_choosing");
    expect((await handleInbound(textMsg(P, "zzqq nowhere 2"))).action).toBe("locality_choosing");
    const giveUp = await handleInbound(textMsg(P, "zzqq nowhere 3"));
    expect(giveUp.action).toBe("locality_unresolved");
    // No locality-less ticket; the grievance is kept as a pending row for staff.
    expect(await allTickets()).toHaveLength(0);
    expect(await allPending()).toHaveLength(1);
    expect((await citizenByPhone(P)).awaitingPendingIntakeId).toBeNull();
  });

  it("two resolved answers to the same locality fold into one issue via dedup", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    // first citizen: held pending, then answers Kolivakkam -> located ticket
    await handleInbound(textMsg("+919810000001", "தண்ணீர் வரலை"));
    await handleInbound(textMsg("+919810000001", "கோலிவாக்கம்"));
    // second citizen: same, answers Kolivakkam -> should fold into the first
    await handleInbound(textMsg("+919810000002", "குடிநீர் பிரச்சனை"));
    const second = await handleInbound(textMsg("+919810000002", "கோலிவாக்கம்"));
    expect(second.action).toBe("created");
    expect(await allTickets()).toHaveLength(2);
    expect(await allIssues()).toHaveLength(1); // folded
    expect(await allPending()).toHaveLength(0);
  });

  it("reuses a known locality on a later grievance — mints instantly, no pending step", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    // First grievance: held pending, then the citizen answers Kolivakkam.
    expect((await handleInbound(textMsg(P, "தண்ணீர் வரலை"))).action).toBe("pending_location");
    const first = await handleInbound(textMsg(P, "கோலிவாக்கம்"));
    if (first.action !== "created") throw new Error("unreachable");
    // Resolve it so the next message is a NEW ticket, not a follow-up attach.
    await h.db
      .update(tickets)
      .set({ status: "resolved" })
      .where(eq(tickets.referenceCode, first.referenceCode));

    // Second grievance, still no locality named — but we know theirs now, so it
    // is reused: minted instantly, no pending step, awaiting stays clear.
    const second = await handleInbound(textMsg(P, "கரன்ட் இல்லை"));
    if (second.action !== "created") throw new Error("unreachable");
    expect((await ticketByCode(second.referenceCode)).ward).toBe("kolivakkam");
    expect(await allPending()).toHaveLength(0);
    expect((await citizenByPhone(P)).awaitingPendingIntakeId).toBeNull();
  });

  it("holds a VOICE grievance pending with its audio+transcript, then mints on answer", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    // Transcript names no village -> can't auto-locate -> held pending (ASR ran
    // BEFORE any ticket, and the audio/transcript are preserved on the row).
    const held = await handleInbound(
      voiceMsg(P, {
        simulated: { transcript: "தண்ணீர் மூணு நாளா வரலை", confidence: 0.9, language: "ta" },
      }),
    );
    expect(held.action).toBe("pending_location");
    expect(await allTickets()).toHaveLength(0);
    const [pending] = await allPending();
    expect(pending.kind).toBe("voice");
    expect(pending.transcript).toContain("தண்ணீர்");
    expect(pending.audioUrl).toBeTruthy();

    // Answer the locality -> the located voice ticket is minted, carrying the
    // already-run ASR (no re-transcription).
    const ans = await handleInbound(textMsg(P, "கோலிவாக்கம்"));
    if (ans.action !== "created") throw new Error("unreachable");
    const ticket = await ticketByCode(ans.referenceCode);
    expect(ticket.ward).toBe("kolivakkam");
    expect(ticket.transcript).toContain("தண்ணீர்");
    expect(ticket.audioUrl).toBe(pending.audioUrl);
    expect(await allPending()).toHaveLength(0);
  });

  it("preserves a held photo and attaches it to the ticket once located", async () => {
    vi.stubEnv("LOCALITY_FALLBACK", "1");
    // A bare photo can't be located -> held pending, but the image is fetched+
    // stored now so it survives until the ticket is minted.
    const held = await handleInbound(imageMsg(P));
    expect(held.action).toBe("pending_location");
    const [pending] = await allPending();
    expect(pending.kind).toBe("image");
    expect(pending.imageStorageUrl).toBeTruthy();

    const ans = await handleInbound(textMsg(P, "கோலிவாக்கம்"));
    if (ans.action !== "created") throw new Error("unreachable");
    const ticket = await ticketByCode(ans.referenceCode);
    expect(ticket.ward).toBe("kolivakkam");
    const atts = await h.db
      .select()
      .from(ticketAttachments)
      .where(eq(ticketAttachments.ticketId, ticket.id));
    expect(atts).toHaveLength(1);
    expect(atts[0].storageUrl).toBe(pending.imageStorageUrl);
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

  it("mints a NEW ticket when a follow-up is a different-category grievance (F1)", async () => {
    // A water report, then an electricity report seconds later. The electricity
    // message is a distinct problem, not an elaboration — it must NOT be folded
    // into the water ticket (which would hide it from staff).
    const created = await handleInbound(textMsg("+919810000001", "தண்ணீர் வரலை"));
    expect(created).toMatchObject({ action: "created", category: "water" });

    const out = await handleInbound(textMsg("+919810000001", "மின்சாரம் இல்லை"));

    expect(out).toMatchObject({ action: "created", category: "electricity" });
    expect(await allTickets()).toHaveLength(2);
    expect(await outboundByTemplate("follow_up_attached")).toHaveLength(0);
  });

  it("still attaches a same-category follow-up (the F1 guard is category-specific)", async () => {
    const created = await handleInbound(textMsg("+919810000001", "தண்ணீர் வரலை"));
    if (created.action !== "created") throw new Error("unreachable");

    const out = await handleInbound(textMsg("+919810000001", "இன்னும் தண்ணீர் வரலை"));

    expect(out).toEqual({ action: "attached", referenceCode: created.referenceCode });
    expect(await allTickets()).toHaveLength(1);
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

describe("handleInbound — LLM emergency layer (F4 part 2)", () => {
  afterEach(() => vi.unstubAllEnvs());

  // A plausible life-safety message with NO emergency keyword — the keyword floor
  // misses it, so only the LLM layer can catch it.
  const NO_KEYWORD_EMERGENCY = "என் அப்பாவுக்கு உடம்பு சரியில்ல, அவசரம்";

  function llmSaysEmergency() {
    generateContent.mockResolvedValue({
      text: JSON.stringify({ category: "other", urgency: "normal", emergency: true }),
    });
  }

  // The emergency notice is sent WITHOUT a ticketId, so sendText doesn't persist
  // it (that needs a ticketId) — the offline path only console.logs it. So we
  // observe the send via that log line: "[whatsapp:offline] -> … (emergency_notice)".
  const emergencySent = (logSpy: ReturnType<typeof vi.spyOn>) =>
    logSpy.mock.calls.some((c: unknown[]) => String(c[0]).includes("(emergency_notice)"));

  it("routes a keyword-negative emergency to 108/112 when SAFETY_LLM is on", async () => {
    vi.stubEnv("INTAKE_LLM", "1");
    vi.stubEnv("SAFETY_LLM", "1");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    llmSaysEmergency();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await handleInbound(textMsg("+919810009001", NO_KEYWORD_EMERGENCY));

    expect(generateContent).toHaveBeenCalled(); // the LLM path actually ran
    expect(emergencySent(logSpy)).toBe(true); // the safety guarantee
  });

  it("does NOT route on the LLM flag when SAFETY_LLM is off (gate respected)", async () => {
    vi.stubEnv("INTAKE_LLM", "1");
    // SAFETY_LLM deliberately unset — the model may say emergency, we don't act.
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    llmSaysEmergency();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await handleInbound(textMsg("+919810009002", NO_KEYWORD_EMERGENCY));

    expect(emergencySent(logSpy)).toBe(false);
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
