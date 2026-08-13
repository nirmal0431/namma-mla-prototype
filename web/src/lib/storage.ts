// Supabase Storage upload for citizen media (voice notes + photos).
//
// Same offline-testable pattern as WhatsApp send and Sarvam ASR: when the
// storage env is present we upload the bytes and return a durable public URL;
// when it is absent we return nothing and the caller keeps a placeholder
// reference so the loop still runs (simulator / offline dev). Flip to live by
// setting SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY + SUPABASE_MEDIA_BUCKET —
// no code change.
//
// We use the Storage REST API via fetch (no @supabase/supabase-js dependency),
// matching the thin-fetch-wrapper style of whatsapp/client.ts and media.ts. The
// service-role key is server-only and MUST NOT be exposed to the client.
//
// CONTEXT.md: citizen media is never deleted — the recording/photo is the
// record. So the bucket should be treated as append-only; we only ever upload.

export const storageConfig = {
  url: (process.env.SUPABASE_URL ?? "").replace(/\/$/, ""),
  serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  bucket: process.env.SUPABASE_MEDIA_BUCKET ?? "citizen-media",
};

// True when we can actually upload to Supabase Storage. Missing url/key =>
// offline: the caller keeps a placeholder reference instead of a real URL.
export function storageLive(): boolean {
  return Boolean(storageConfig.url && storageConfig.serviceKey);
}

export interface UploadResult {
  // Public URL of the stored object, playable/renderable in the dashboard.
  publicUrl: string;
}

// Upload bytes to the media bucket at `path` and return a public URL. The bucket
// is expected to be PUBLIC (read) so the dashboard <audio>/<img> can load the
// object URL directly; only the server holds the service key that can write.
// Throws on a non-2xx upload so the caller can decide to fall back — callers in
// the intake pipeline treat a failed upload as "keep the placeholder", never as
// a lost message.
export async function uploadMedia(
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<UploadResult> {
  const base = storageConfig.url;
  const bucket = encodeURIComponent(storageConfig.bucket);
  // upsert:false — paths are reference-code scoped and unique, and media is
  // append-only, so a collision means a bug we want to see, not silently
  // overwrite the record.
  const res = await fetch(`${base}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${storageConfig.serviceKey}`,
      "Content-Type": contentType,
      "x-upsert": "false",
    },
    // Uint8Array is a valid BodyInit; send the raw bytes.
    body: bytes as unknown as BodyInit,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`storage upload failed: ${res.status} ${detail}`.trim());
  }

  return {
    publicUrl: `${base}/storage/v1/object/public/${storageConfig.bucket}/${path}`,
  };
}
