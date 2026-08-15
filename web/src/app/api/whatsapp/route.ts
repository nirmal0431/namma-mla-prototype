// Meta WhatsApp Cloud API webhook.
//   GET  — one-time verification handshake (hub.challenge echo).
//   POST — inbound messages. We verify the signature, normalize each message,
//          and hand it to the intake pipeline.
//
// Returns 200 quickly even on handler errors: Meta retries non-2xx, which would
// duplicate messages. We log failures instead. (Durable inbound queueing on
// failure is a Phase 5 hardening item.)

import { verifyChallenge, verifySignature } from "@/lib/whatsapp/verify";
import { handleInbound } from "@/lib/intake";
import type { NormalizedInbound } from "@/lib/whatsapp/types";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const challenge = verifyChallenge(
    url.searchParams.get("hub.mode"),
    url.searchParams.get("hub.verify_token"),
    url.searchParams.get("hub.challenge"),
  );
  if (challenge === null) {
    return new Response("Forbidden", { status: 403 });
  }
  return new Response(challenge, { status: 200 });
}

export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  const sig = verifySignature(raw, request.headers.get("x-hub-signature-256"));
  if (!sig.ok) {
    return new Response("Invalid signature", { status: 401 });
  }

  let payload: MetaWebhook;
  try {
    payload = JSON.parse(raw) as MetaWebhook;
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  const inbound = parseMetaWebhook(payload);
  for (const msg of inbound) {
    try {
      await handleInbound(msg);
    } catch (err) {
      console.error(`[whatsapp] intake failed for ${msg.messageId}:`, err);
    }
  }

  return new Response("OK", { status: 200 });
}

// --- Meta payload -> normalized inbound -----------------------------------

interface MetaWebhook {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: MetaMessage[];
      };
    }>;
  }>;
}

interface MetaMessage {
  from: string; // digits, no "+"
  id: string;
  timestamp: string; // unix seconds
  type: string; // text | audio | image | interactive | video | document | ...
  text?: { body: string };
  audio?: { id: string; mime_type: string; voice?: boolean };
  image?: { id: string; mime_type: string; caption?: string };
  interactive?: {
    type: string; // "list_reply" | "button_reply"
    list_reply?: { id: string; title: string };
    button_reply?: { id: string; title: string };
  };
}

export function parseMetaWebhook(payload: MetaWebhook): NormalizedInbound[] {
  const out: NormalizedInbound[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const m of change.value?.messages ?? []) {
        out.push(normalizeMessage(m));
      }
    }
  }
  return out;
}

function normalizeMessage(m: MetaMessage): NormalizedInbound {
  const base = {
    messageId: m.id,
    from: m.from.startsWith("+") ? m.from : `+${m.from}`,
    timestamp: new Date(Number(m.timestamp) * 1000),
  };

  if (m.type === "text" && m.text) {
    return { ...base, kind: "text", text: m.text.body };
  }
  if (m.type === "audio" && m.audio) {
    return {
      ...base,
      kind: "voice",
      media: { id: m.audio.id, mimeType: m.audio.mime_type },
    };
  }
  if (m.type === "image" && m.image) {
    return {
      ...base,
      kind: "image",
      // The caption (if any) is the grievance text and drives categorisation.
      text: m.image.caption,
      media: { id: m.image.id, mimeType: m.image.mime_type },
    };
  }
  if (m.type === "interactive" && m.interactive) {
    // A tap on a list row / button we sent (locality fallback). The reply id is
    // a locality gazetteer id.
    const reply = m.interactive.list_reply ?? m.interactive.button_reply;
    if (reply) {
      return {
        ...base,
        kind: "interactive",
        interactiveReplyId: reply.id,
        interactiveReplyTitle: reply.title,
      };
    }
  }
  return { ...base, kind: "unsupported", unsupportedType: m.type };
}
