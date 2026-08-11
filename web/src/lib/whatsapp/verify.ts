// Meta webhook verification: the GET handshake and the POST signature check.

import crypto from "node:crypto";
import { whatsappConfig } from "@/lib/config";

// GET handshake: Meta calls the webhook once with hub.mode=subscribe and our
// verify token; we echo hub.challenge back on a match. Returns the challenge
// string to send (200) or null to reject (403).
export function verifyChallenge(
  mode: string | null,
  token: string | null,
  challenge: string | null,
): string | null {
  if (mode === "subscribe" && token && token === whatsappConfig.verifyToken) {
    return challenge ?? "";
  }
  return null;
}

// POST signature: Meta signs the raw body with the app secret (X-Hub-Signature-256:
// "sha256=<hex>"). We recompute and compare in constant time.
//
// Offline (no app secret configured) we cannot verify, so we ALLOW the request
// and let the caller warn. This is only reachable with WHATSAPP_APP_SECRET unset,
// i.e. never in a live deployment where the secret must be present.
export function verifySignature(
  rawBody: string,
  signatureHeader: string | null,
): { ok: boolean; reason?: string } {
  if (!whatsappConfig.appSecret) {
    return { ok: true, reason: "no-app-secret-offline" };
  }
  if (!signatureHeader?.startsWith("sha256=")) {
    return { ok: false, reason: "missing-signature" };
  }
  const expected = crypto
    .createHmac("sha256", whatsappConfig.appSecret)
    .update(rawBody, "utf8")
    .digest("hex");
  const provided = signatureHeader.slice("sha256=".length);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(provided, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: "signature-mismatch" };
  }
  return { ok: true };
}
