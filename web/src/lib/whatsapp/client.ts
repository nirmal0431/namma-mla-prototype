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
import {
  whatsappConfig,
  whatsappLive,
  OUTBOUND_MAX_ATTEMPTS,
  OUTBOUND_BACKOFF_MS,
} from "@/lib/config";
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
    result = await sendWithRetry(to, body);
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

// Retry transient send failures with exponential backoff before giving up.
// A retry is only worthwhile for transient errors (network, HTTP 5xx / 429); a
// 4xx (bad request, invalid number) will fail identically, so we stop early.
async function sendWithRetry(to: string, body: string): Promise<SendResult> {
  let last: SendResult = { delivered: false, status: "failed", live: true };
  for (let attempt = 1; attempt <= OUTBOUND_MAX_ATTEMPTS; attempt++) {
    last = await postToMeta(to, body);
    if (last.delivered || !isTransient(last.errorCode)) return last;
    if (attempt < OUTBOUND_MAX_ATTEMPTS) {
      await sleep(OUTBOUND_BACKOFF_MS * 2 ** (attempt - 1));
    }
  }
  return last; // exhausted attempts -> stays `failed`, surfaced in the dashboard
}

function isTransient(errorCode: string | undefined): boolean {
  if (!errorCode) return true; // network/unknown error -> worth a retry
  if (errorCode === "http_429") return true; // rate limited
  const m = errorCode.match(/^http_(\d{3})$/);
  if (m) return Number(m[1]) >= 500; // 5xx transient; 4xx permanent
  return true; // fetch threw (e.g. timeout) -> transient
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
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
