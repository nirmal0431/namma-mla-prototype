// Citizen media handling — voice notes and photos. Live: resolve the Meta media
// id to a temporary URL, download the bytes, and persist them to Supabase
// Storage. Offline: return a stable stub URL so the ticket has a media reference
// and the loop runs without a storage bucket.
//
// CONTEXT.md: citizen media is NEVER deleted, even after transcript correction —
// the recording/photo is the record. So this returns a durable reference, never
// a throwaway. When storage isn't wired yet we hand back a meta:// reference so
// the bytes are at least in memory for the current request and nothing is lost.

import { whatsappConfig, whatsappLive } from "@/lib/config";
import { storageLive, uploadMedia } from "@/lib/storage";

export type MediaKind = "audio" | "image";

export interface StoredMedia {
  url: string;
  bytes?: Uint8Array; // present only when we actually downloaded
  mimeType?: string; // reported by Meta on the live path
  stub: boolean;
}

// Back-compat shape for the voice path (ASR + intake read `audioUrl`).
export interface StoredAudio {
  audioUrl: string;
  bytes?: Uint8Array;
  stub: boolean;
}

const EXT: Record<MediaKind, string> = { audio: "ogg", image: "jpg" };

// Download a citizen's media and return a durable reference to store. `ref` is
// the ticket reference code (or a short tag like "followup") — it scopes the
// storage path so objects are traceable back to a ticket.
export async function fetchAndStoreMedia(
  mediaId: string,
  kind: MediaKind,
  ref: string,
): Promise<StoredMedia> {
  if (!whatsappLive()) {
    // Offline placeholder. Distinct from seed:// so staff/tools can tell a
    // simulated intake from seed data. Real upload lands when live + storage.
    return { url: `stub://${kind}/${ref}.${EXT[kind]}`, stub: true };
  }

  const { bytes, mimeType } = await downloadFromMeta(mediaId);

  if (storageLive()) {
    const ext = extFromMime(mimeType) ?? EXT[kind];
    const path = `${kind}/${ref}-${mediaId}.${ext}`;
    try {
      const { publicUrl } = await uploadMedia(path, bytes, mimeType);
      return { url: publicUrl, bytes, mimeType, stub: false };
    } catch (err) {
      // Upload failed — keep the message. Fall back to the pre-storage meta://
      // reference (bytes stay in memory for this request, e.g. ASR still runs).
      console.error(`[media] storage upload failed for ${ref}:`, err);
      return { url: `meta://media/${mediaId}`, bytes, mimeType, stub: false };
    }
  }

  // Live Meta but storage not wired yet: pre-Storage placeholder, bytes in hand.
  return { url: `meta://media/${mediaId}`, bytes, mimeType, stub: false };
}

// Voice-note convenience wrapper. Keeps the `audioUrl` field the ASR + intake
// voice path already expect, so that code is untouched.
export async function fetchAndStoreAudio(
  mediaId: string,
  referenceCode: string,
): Promise<StoredAudio> {
  const m = await fetchAndStoreMedia(mediaId, "audio", referenceCode);
  return { audioUrl: m.url, bytes: m.bytes, stub: m.stub };
}

async function downloadFromMeta(
  mediaId: string,
): Promise<{ bytes: Uint8Array; mimeType: string }> {
  const base = `https://graph.facebook.com/${whatsappConfig.apiVersion}`;
  const auth = { Authorization: `Bearer ${whatsappConfig.accessToken}` };

  // Two-step: media id -> short-lived URL (+ mime_type) -> bytes.
  const metaRes = await fetch(`${base}/${mediaId}`, { headers: auth });
  if (!metaRes.ok) throw new Error(`media lookup failed: ${metaRes.status}`);
  const meta = (await metaRes.json()) as { url: string; mime_type?: string };

  const fileRes = await fetch(meta.url, { headers: auth });
  if (!fileRes.ok) throw new Error(`media download failed: ${fileRes.status}`);
  const bytes = new Uint8Array(await fileRes.arrayBuffer());
  return { bytes, mimeType: meta.mime_type ?? "application/octet-stream" };
}

// Map a Meta mime type to a file extension for the storage path. Falls back to
// the caller's default when the mime is unknown.
function extFromMime(mime: string): string | null {
  const m: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "audio/ogg": "ogg",
    "audio/mpeg": "mp3",
    "audio/mp4": "m4a",
    "audio/amr": "amr",
  };
  return m[mime.split(";")[0].trim()] ?? null;
}
