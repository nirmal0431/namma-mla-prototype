// Outbound send. Live: POST to Meta's Cloud API. Offline (no access token): log
// the message and record it, so the loop is fully exercised without a number.
//
// Every citizen-facing message tied to a ticket is written to OutboundMessage so
// we can prove what was sent (CONTEXT.md: "prove what was sent when a citizen
// says they were never told"). Ticket-less messages (first-contact greeting,
// unsupported-media reply) are sent but not DB-logged — OutboundMessage.ticketId
// is NOT NULL by design.

import { db } from "@/db";
import { outboundMessages } from "@/db/schema";
import { whatsappConfig, whatsappLive } from "@/lib/config";
import type { TemplateKey } from "@/lib/templates";

interface SendOpts {
  templateKey: TemplateKey;
  ticketId?: string; // when present, the send is logged to OutboundMessage
}

export interface SendResult {
  delivered: boolean;
  status: "sent" | "failed";
  errorCode?: string;
  live: boolean;
}

export async function sendText(
  to: string,
  body: string,
  opts: SendOpts,
): Promise<SendResult> {
  let result: SendResult;

  if (whatsappLive()) {
    result = await postToMeta(to, body);
  } else {
    // Offline: pretend it went out. Visible in the simulator console.
    console.log(`[whatsapp:offline] -> ${to} (${opts.templateKey})\n${body}\n`);
    result = { delivered: true, status: "sent", live: false };
  }

  if (opts.ticketId) {
    await db.insert(outboundMessages).values({
      ticketId: opts.ticketId,
      templateKey: opts.templateKey,
      renderedBody: body,
      deliveryStatus: result.status,
      errorCode: result.errorCode ?? null,
    });
  }

  return result;
}

async function postToMeta(to: string, body: string): Promise<SendResult> {
  const url = `https://graph.facebook.com/${whatsappConfig.apiVersion}/${whatsappConfig.phoneNumberId}/messages`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${whatsappConfig.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: to.replace(/^\+/, ""),
        type: "text",
        text: { body },
      }),
    });
    if (!res.ok) {
      return {
        delivered: false,
        status: "failed",
        errorCode: `http_${res.status}`,
        live: true,
      };
    }
    return { delivered: true, status: "sent", live: true };
  } catch (err) {
    return {
      delivered: false,
      status: "failed",
      errorCode: err instanceof Error ? err.name : "send_error",
      live: true,
    };
  }
}
