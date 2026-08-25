// Reference data for the prototype.
//
// Categories and wards are DATA, not hardcoded enums, so a councillor or
// panchayat version of the product can carry a different list without a code
// change. See CONTEXT.md and the scaling-vision decision in the roadmap.
//
// Naming stays role-neutral across the app: we say "office" / "representative",
// never "MLA" hardcoded, so the same code serves any elected representative.

import { localityById } from "@/lib/locality";

export const CATEGORIES = [
  { key: "water", en: "Water", ta: "தண்ணீர்" },
  { key: "electricity", en: "Electricity", ta: "மின்சாரம்" },
  { key: "roads", en: "Roads", ta: "சாலைகள்" },
  { key: "drainage", en: "Drainage / Sanitation", ta: "வடிகால் / துப்புரவு" },
  { key: "ration", en: "Ration / PDS", ta: "ரேஷன் / பொது விநியோகம்" },
  { key: "pension", en: "Pension / Welfare", ta: "ஓய்வூதியம் / நலன்" },
  { key: "certificates", en: "Certificates / Patta", ta: "சான்றிதழ் / பட்டா" },
  { key: "other", en: "Other", ta: "மற்றவை" },
] as const;

export type CategoryKey = (typeof CATEGORIES)[number]["key"];
export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key) as CategoryKey[];

// Demo ward placeholders. Politically neutral names, fixed list (not free
// text) to prevent spelling-variant bad merges. Swap these in one place when a
// real target constituency is chosen.
export const WARDS = [
  { key: "ward_1", en: "Gandhi Nagar", ta: "காந்தி நகர்" },
  { key: "ward_2", en: "Kaveri Nagar", ta: "காவேரி நகர்" },
  { key: "ward_3", en: "Thendral Nagar", ta: "தென்றல் நகர்" },
  { key: "ward_4", en: "Meenakshi Nagar", ta: "மீனாட்சி நகர்" },
] as const;

export type WardKey = (typeof WARDS)[number]["key"];
export const WARD_KEYS = WARDS.map((w) => w.key) as WardKey[];

// Ticket status flow: received -> in_progress -> resolved, plus a terminal
// closed_no_action that requires a reason.
export const STATUSES = [
  "received",
  "in_progress",
  "resolved",
  "closed_no_action",
] as const;
export type Status = (typeof STATUSES)[number];

// Fixed reasons required when an Issue is closed with no action possible.
export const CLOSE_REASONS = [
  { key: "not_our_jurisdiction", en: "Not within the office's jurisdiction" },
  { key: "duplicate_external", en: "Already handled through another channel" },
  { key: "insufficient_info", en: "Not enough information to act" },
  { key: "resolved_by_dept", en: "Resolved directly by the department" },
  { key: "not_a_grievance", en: "Not a civic grievance" },
] as const;
export type CloseReasonKey = (typeof CLOSE_REASONS)[number]["key"];

export const URGENCIES = ["normal", "urgent"] as const;
export type Urgency = (typeof URGENCIES)[number];

export const LANGUAGES = ["ta", "ta_latn", "en", "mixed"] as const;
export type Language = (typeof LANGUAGES)[number];

// --- Display helpers -----------------------------------------------------
// Staff-facing UI is bilingual: English label with the Tamil below it. Keys
// stay stable in the DB; only these lookups turn a key into human text.

const CATEGORY_BY_KEY = new Map(CATEGORIES.map((c) => [c.key, c]));
const WARD_BY_KEY = new Map(WARDS.map((w) => [w.key, w]));

export function categoryLabel(key: string | null | undefined): { en: string; ta: string } {
  if (!key) return { en: "Uncategorised", ta: "வகைப்படுத்தப்படவில்லை" };
  const c = CATEGORY_BY_KEY.get(key as CategoryKey);
  return c ? { en: c.en, ta: c.ta } : { en: key, ta: key };
}

export function wardLabel(key: string | null | undefined): { en: string; ta: string } {
  if (!key) return { en: "No locality", ta: "பகுதி இல்லை" };
  const w = WARD_BY_KEY.get(key as WardKey);
  if (w) return { en: w.en, ta: w.ta };
  // Locality auto-detect writes gazetteer ids (e.g. "kolivakkam") into the ward
  // column; resolve those to their bilingual names for the dashboard.
  const loc = localityById(key);
  if (loc) return { en: loc.en, ta: loc.ta };
  return { en: key, ta: key };
}

// Status labels + a tone key the UI maps to a colour. Tamil included because
// staff read it faster; these are staff-only and never sent to a citizen.
export const STATUS_META: Record<Status, { en: string; ta: string; tone: string }> = {
  received: { en: "Received", ta: "பெறப்பட்டது", tone: "received" },
  in_progress: { en: "In progress", ta: "நடவடிக்கையில்", tone: "progress" },
  resolved: { en: "Resolved", ta: "தீர்க்கப்பட்டது", tone: "resolved" },
  closed_no_action: { en: "Closed — no action", ta: "மூடப்பட்டது", tone: "closed" },
};

export function statusLabel(key: string): { en: string; ta: string; tone: string } {
  return STATUS_META[key as Status] ?? { en: key, ta: key, tone: "received" };
}

const CLOSE_REASON_BY_KEY = new Map(CLOSE_REASONS.map((r) => [r.key, r]));
export function closeReasonLabel(key: string | null | undefined): string {
  if (!key) return "";
  return CLOSE_REASON_BY_KEY.get(key as CloseReasonKey)?.en ?? key;
}

// Whole-days since a timestamp, floored. Used for the age column.
export function ageInDays(from: Date): number {
  return Math.floor((Date.now() - from.getTime()) / (24 * 60 * 60 * 1000));
}

// When a report was received, in the office's wall clock (IST). Used on the
// ticket detail so staff can see the exact date + time a grievance came in,
// not just the "Nd" age. e.g. "22 Aug 2026, 3:45 PM".
const RECEIVED_FMT = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});
export function formatReceivedIST(at: Date): string {
  // en-IN renders the meridiem lowercase ("pm"); uppercase it for the UI.
  return RECEIVED_FMT.format(at).replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
}
