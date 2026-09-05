// Runtime configuration + service gating for Phase 3.
//
// The citizen loop is built to run WITHOUT live credentials: each external
// service (WhatsApp send, media download, Sarvam ASR) checks whether its env is
// present and falls back to an offline stub when it is not. This lets the whole
// intake flow run against a simulated Meta webhook and the real Supabase data
// model, with tickets landing in the dashboard, before any number is bought or
// verified. Flip to live by filling web/.env.local — no code change.

export const whatsappConfig = {
  phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
  accessToken: process.env.WHATSAPP_ACCESS_TOKEN ?? "",
  verifyToken: process.env.WHATSAPP_VERIFY_TOKEN ?? "",
  appSecret: process.env.WHATSAPP_APP_SECRET ?? "",
  apiVersion: process.env.WHATSAPP_API_VERSION ?? "v21.0",
};

export const sarvamConfig = {
  apiKey: process.env.SARVAM_API_KEY ?? "",
  url: process.env.SARVAM_ASR_URL ?? "https://api.sarvam.ai/speech-to-text",
  model: process.env.SARVAM_MODEL ?? "saarika:v2",
};

// Semantic intake (A1). An LLM reads the raw Tamil/Tanglish/transcript and
// returns a sharper category + urgency (plus a summary and extracted facts we
// don't persist yet) than the keyword matcher can. Provider-agnostic behind
// categorizeSmart(): Gemini for the prototype, Claude planned for the real
// version — only geminiConfig + the client call change. gemini-3.1-flash-lite
// is the current stable cost floor (~$0.30 / 1000 messages); 2.5-flash-lite is
// fractionally cheaper but retires 16 Oct 2026, so we don't build on it.
// Model is fine to capture at load; the API key is read at call time (see
// geminiApiKey / intakeLlmEnabled) so tests and the simulator can toggle it,
// matching the demoAllowlist convention below.
export const geminiConfig = {
  model: process.env.INTAKE_LLM_MODEL ?? "gemini-3.1-flash-lite",
};

export function geminiApiKey(): string {
  return process.env.GEMINI_API_KEY ?? "";
}

// F3: the office identity used in the greeting / non-grievance intro. Neutral
// and party-neutral by default (no tenancy); a real deployment sets OFFICE_NAME
// to its own office name in Tamil GENITIVE form (e.g. "… தொகுதி அலுவலகத்தின்") so
// the bot personalises without a code change and the sentence still reads right.
export function officeName(): string {
  return process.env.OFFICE_NAME || "உங்கள் பகுதி அலுவலகத்தின்";
}

// Tamil ASR provider. Sarvam is the default; the 25 Aug live sweep showed Sarvam
// STT failing on real WhatsApp voice, so a Gemini provider drops in behind the
// same transcribe() seam (src/lib/asr) and is chosen by ASR_PROVIDER=gemini.
// Read at call time so tests/the simulator can toggle it. Gemini ASR reuses
// GEMINI_API_KEY (shared with intake); ASR_LLM_MODEL overrides the model if the
// intake flash-lite model doesn't accept audio input (the bake-off decides —
// see docs/ideas/gemini-asr-migration.md). Whatever the provider, a failed call
// degrades to an empty needs_review transcript (audio retained), never a crash.
export function asrProvider(): "sarvam" | "gemini" {
  return process.env.ASR_PROVIDER === "gemini" ? "gemini" : "sarvam";
}
export const asrConfig = {
  llmModel: process.env.ASR_LLM_MODEL ?? "gemini-3.1-flash-lite",
};
// Audio transcription is heavier than a text classification, so a longer budget.
export const ASR_TIMEOUT_MS = Number(process.env.ASR_TIMEOUT_MS) || 15000;

// How long we wait on the classifier before giving up and falling back to the
// keyword matcher. The citizen already has their TN receipt by the time this
// runs (it's on the dedup seam, post-confirmation), so a slow model delays only
// the dashboard category, never the reply — but we still cap it so a hung
// request can't wedge intake.
export const INTAKE_LLM_TIMEOUT_MS = 8000;

// True when we can actually call Meta's send API. Missing token => offline: we
// log the outbound message to the DB instead of sending it.
export function whatsappLive(): boolean {
  return Boolean(whatsappConfig.accessToken && whatsappConfig.phoneNumberId);
}

export function sarvamLive(): boolean {
  return Boolean(sarvamConfig.apiKey);
}

// Voice notes over this length are transcribed for the first 120s only and
// flagged `truncated` for staff review (PRD 6.x).
export const MAX_VOICE_SECONDS = 120;

// ASR confidence below this routes the ticket to `needs_review`. Starting value
// only — CONTEXT.md defers real calibration to ~30 Tamil samples before the
// Phase 5 demo rehearsal. Seed data uses 0.42 (review) and 0.88 (clean), so 0.6
// separates them; tune here once calibrated.
export const NEEDS_REVIEW_THRESHOLD = 0.6;

// A same-number message within this window attaches to the open ticket as a
// note instead of creating a new one. PRD flags the 10-minute value as a guess.
export const FOLLOW_UP_WINDOW_MS = 10 * 60 * 1000;

// Phase 4 duplicate detection: a new ticket is compared to OPEN issues in the
// same category + ward created within this window. Above the match it folds
// into that parent Issue and bumps its count. 30 days per the roadmap.
export const DEDUP_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

// Phase 4 auto status-update rate limit: at most one automatic message per
// ticket per hour, so a burst of staff status taps can't spam a citizen.
export const STATUS_UPDATE_RATE_LIMIT_MS = 60 * 60 * 1000;

// Phase 5 quiet window: after we send a number a no-ticket NOTICE (demo refusal
// or non-grievance reply), we stay silent to it for this long. Stops a spammer
// or a confused sender from being pinged on every message.
export const QUIET_WINDOW_MS = 60 * 60 * 1000;

// Phase 5 outbound retry: transient send failures are retried with exponential
// backoff before the message is marked `failed` and surfaced in the dashboard.
export const OUTBOUND_MAX_ATTEMPTS = 3;
export const OUTBOUND_BACKOFF_MS = 300; // 300ms, 600ms, 1200ms ...

// Phase 5 demo gate. The demo number must REFUSE to create tickets from real
// grievances (CONTEXT.md risk #4) while still letting the presenter demo the
// full flow. DEMO_ALLOWLIST is a comma-separated list of E.164 numbers that ARE
// allowed to create tickets; every other number gets the Tamil demo-notice +
// CM Helpline 1100 and no ticket.
//
// Read at CALL TIME (not module load) so tests/the simulator can toggle it. When
// the allowlist is EMPTY the gate is OFF and everyone is treated as a tester —
// this keeps offline dev and `npm run simulate` working. BEFORE A LIVE DEMO, set
// DEMO_ALLOWLIST to your presenter/test numbers so real senders are refused.
export function demoAllowlist(): Set<string> {
  const raw = process.env.DEMO_ALLOWLIST ?? "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

export function isDemoTester(phone: string): boolean {
  const list = demoAllowlist();
  if (list.size === 0) return true; // gate off: offline dev / simulator
  return list.has(phone);
}

// Locality-on-Tap fallback gate. Auto-match (recognising a village named in the
// message) is ALWAYS on and harmless. But the conversational fallback — asking a
// citizen for their locality when none was detected, then reading their next
// message as the answer — intercepts follow-up messages, which would disrupt the
// generic 4-ward demo and the multi-message simulator. So it's OFF by default and
// enabled only for a gazetteer-backed deployment (e.g. Uthiramerur). Read at call
// time so tests can toggle it. Set LOCALITY_FALLBACK=1 to enable.
export function localityFallbackEnabled(): boolean {
  return process.env.LOCALITY_FALLBACK === "1";
}

// Semantic intake gate. OFF by default so the offline simulator and the unit
// tests never touch the network — the keyword categorise() runs exactly as
// before. Turned on (INTAKE_LLM=1, with a real GEMINI_API_KEY) for a live
// deployment. Read at call time so tests can toggle it.
export function intakeLlmEnabled(): boolean {
  return process.env.INTAKE_LLM === "1" && Boolean(geminiApiKey());
}

// LLM emergency-detection gate (F4 part 2). The keyword matcher (safety.ts) is
// the always-on floor; when SAFETY_LLM=1 the intake LLM ALSO returns an
// emergency flag, OR-combined with the keywords so genuine life-safety messages
// that no keyword catches ("என் அப்பாவுக்கு உடம்பு சரியில்ல, அவசரம்") still route
// to 108/112. Requires the intake LLM to actually run (the flag rides the same
// categorizeSmart call — no extra request); OFF or on failure → keyword-only,
// still safe. A false positive only shows the emergency numbers, so we OR (max
// recall). Read at call time so tests can toggle it.
export function safetyLlmEnabled(): boolean {
  return process.env.SAFETY_LLM === "1" && intakeLlmEnabled();
}

// Staffer copilot gate (Direction B). The cluster-brief summariser is OFF by
// default so offline dev, the simulator, and the unit tests never call the
// network. Turned on (COPILOT=1, with a real GEMINI_API_KEY) for a live
// deployment; reuses the same Gemini key/model as intake. Read at call time so
// tests + the dashboard prop can toggle it. See docs/ideas/staffer-copilot.md.
export function copilotEnabled(): boolean {
  return process.env.COPILOT === "1" && Boolean(geminiApiKey());
}

// How long we wait on the cluster-brief model before giving up. The staffer
// triggers this by expanding a cluster, so it runs in the foreground of a click
// — cap it tighter than intake so a hung request can't leave a spinner stuck;
// on timeout we fall back to the per-ticket AI reads that are already on screen.
export const COPILOT_TIMEOUT_MS = 12000;

// Priority-rank gate (docs/ideas/semantic-sense-making.md). Reorders the board
// by a deterministic priority score instead of the two-level urgent→oldest sort.
// OFF by default so the queue order is a deliberate, reversible switch a staffer
// can A/B. Needs NO API key or network — the score is pure arithmetic over data
// A1 already wrote onto each ticket, so it's gated only to keep the ordering
// change opt-in. Read at call time. See src/lib/priority.ts.
export function priorityRankEnabled(): boolean {
  return process.env.COPILOT_PRIORITY === "1";
}
