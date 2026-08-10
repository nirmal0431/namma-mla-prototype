// Reference data for the prototype.
//
// Categories and wards are DATA, not hardcoded enums, so a councillor or
// panchayat version of the product can carry a different list without a code
// change. See CONTEXT.md and the scaling-vision decision in the roadmap.
//
// Naming stays role-neutral across the app: we say "office" / "representative",
// never "MLA" hardcoded, so the same code serves any elected representative.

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
