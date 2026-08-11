// Voice-note media handling. Live: resolve the Meta media id to a temporary URL,
// download the bytes, and persist them (Supabase Storage in a later wiring step).
// Offline: return a stable stub URL so the ticket has an audioUrl and the loop
// runs without a storage bucket.
//
// CONTEXT.md: audio is NEVER deleted, even after transcript correction — the
// recording is the record. So this returns a durable reference, never a
// throwaway.

import { whatsappConfig, whatsappLive } from "@/lib/config";

export interface StoredAudio {
  audioUrl: string;
  bytes?: Uint8Array; // present only when we actually downloaded
  stub: boolean;
}

// Download the voice note and return a durable reference to store on the ticket.
export async function fetchAndStoreAudio(
  mediaId: string,
  referenceCode: string,
): Promise<StoredAudio> {
  if (!whatsappLive()) {
    // Offline placeholder. Distinct from seed:// so staff/tools can tell a
    // simulated intake from seed data. Real upload lands when Storage is wired.
    return { audioUrl: `stub://audio/${referenceCode}.ogg`, stub: true };
  }

  const bytes = await downloadFromMeta(mediaId);
  // TODO(phase-3-live): upload `bytes` to a Supabase Storage bucket and return
  // its object URL. Until the bucket + service key are configured we keep the
  // bytes in memory and hand back a meta:// reference so nothing is lost.
  return { audioUrl: `meta://media/${mediaId}`, bytes, stub: false };
}

async function downloadFromMeta(mediaId: string): Promise<Uint8Array> {
  const base = `https://graph.facebook.com/${whatsappConfig.apiVersion}`;
  const auth = { Authorization: `Bearer ${whatsappConfig.accessToken}` };

  // Two-step: media id -> short-lived URL -> bytes.
  const metaRes = await fetch(`${base}/${mediaId}`, { headers: auth });
  if (!metaRes.ok) throw new Error(`media lookup failed: ${metaRes.status}`);
  const { url } = (await metaRes.json()) as { url: string };

  const fileRes = await fetch(url, { headers: auth });
  if (!fileRes.ok) throw new Error(`media download failed: ${fileRes.status}`);
  return new Uint8Array(await fileRes.arrayBuffer());
}
