import { describe, it, expect, vi } from "vitest";

// route.ts pulls in the intake pipeline, which imports @/db (throws on import
// without a live connection). We only test the pure payload parser, so stub @/db.
vi.mock("@/db", () => ({ db: {}, client: undefined }));

import { parseMetaWebhook } from "@/app/api/whatsapp/route";

function wrap(message: Record<string, unknown>) {
  return { entry: [{ changes: [{ value: { messages: [message] } }] }] } as unknown as Parameters<
    typeof parseMetaWebhook
  >[0];
}
const meta = { from: "919812345678", id: "wamid.1", timestamp: "1700000000" };

describe("parseMetaWebhook", () => {
  it("normalizes a text message and prefixes the phone with +", () => {
    const [m] = parseMetaWebhook(wrap({ ...meta, type: "text", text: { body: "hi" } }));
    expect(m).toMatchObject({ kind: "text", text: "hi", from: "+919812345678" });
  });

  it("normalizes an interactive list_reply into an interactive inbound", () => {
    const [m] = parseMetaWebhook(
      wrap({
        ...meta,
        type: "interactive",
        interactive: { type: "list_reply", list_reply: { id: "kolivakkam", title: "கோலிவாக்கம்" } },
      }),
    );
    expect(m).toMatchObject({
      kind: "interactive",
      interactiveReplyId: "kolivakkam",
      interactiveReplyTitle: "கோலிவாக்கம்",
    });
  });

  it("normalizes an interactive button_reply too", () => {
    const [m] = parseMetaWebhook(
      wrap({
        ...meta,
        type: "interactive",
        interactive: { type: "button_reply", button_reply: { id: "uthiramerur", title: "X" } },
      }),
    );
    expect(m).toMatchObject({ kind: "interactive", interactiveReplyId: "uthiramerur" });
  });

  it("falls back to unsupported for other types", () => {
    const [m] = parseMetaWebhook(wrap({ ...meta, type: "location" }));
    expect(m).toMatchObject({ kind: "unsupported", unsupportedType: "location" });
  });
});
