// Drizzle schema — the five core entities from PRD section 7.
//
// Key modelling rule: Ticket and Issue are SEPARATE. Citizens experience
// Tickets (their own report, their own ID, their own updates). Staff work on
// Issues (the deduplicated real-world problem). Status lives on the Issue and
// propagates down to its Tickets. Collapsing these makes merge/split
// impossible to undo, so they stay apart.

import {
  pgTable,
  uuid,
  text,
  boolean,
  doublePrecision,
  integer,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";

// Facts the semantic-intake classifier extracts from a grievance (A1). Stored
// as jsonb on tickets/pending_intakes; null when the keyword fallback ran (it
// extracts nothing). Every field is best-effort and may be null.
export interface GrievanceFacts {
  what: string | null;
  where: string | null;
  sinceWhen: string | null;
  severity: string | null;
}

// --- Citizen -------------------------------------------------------------
// One person, identified by phone number. consent_given_at stays null in the
// prototype (fake data only); a real value is required before any v2 go-live.
export const citizens = pgTable("citizens", {
  id: uuid("id").defaultRandom().primaryKey(),
  phoneE164: text("phone_e164").notNull().unique(), // encrypted at rest in v2
  preferredLanguage: text("preferred_language").notNull().default("ta"), // ta | en
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  consentGivenAt: timestamp("consent_given_at", { withTimezone: true }), // null in prototype
  // Phase 5: last time we sent this number a no-ticket NOTICE (demo refusal or
  // non-grievance reply). Used to stay quiet for an hour so a spammer or a
  // confused sender can't be pinged repeatedly. Null = never noticed.
  lastNoticeAt: timestamp("last_notice_at", { withTimezone: true }),
  // Locality-on-Tap fallback: when a grievance is created without a detected
  // locality we ask the citizen which village it is; this holds the ticket that
  // question is about, so their NEXT message is read as the answer. Cleared once
  // the locality is set (or the ask is abandoned). Null = not awaiting an answer.
  awaitingLocalityTicketId: uuid("awaiting_locality_ticket_id"),
  // Locality-first ticketing: for a BRAND-NEW citizen whose grievance we can't
  // locate yet, we hold the grievance as a pending_intakes row (NOT a ticket, no
  // TN) and ask their locality first; this points at that pending row so their
  // NEXT message is read as the location answer. On answer we mint the located
  // ticket and clear this. Null = not awaiting a first-time location.
  awaitingPendingIntakeId: uuid("awaiting_pending_intake_id"),
});

// --- Issue ---------------------------------------------------------------
// A deduplicated real-world problem. Status here is authoritative and
// propagates to every linked Ticket. report_count is denormalised = count of
// linked tickets. Defined before Ticket because Ticket references it.
export const issues = pgTable(
  "issues",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    category: text("category").notNull(), // CategoryKey
    ward: text("ward"), // WardKey, nullable
    summary: text("summary").notNull(), // from first ticket, staff-editable
    reportCount: integer("report_count").notNull().default(1),
    urgency: text("urgency").notNull().default("normal"), // max of constituent tickets
    status: text("status").notNull().default("received"),
    closeReason: text("close_reason"), // required when status = closed_no_action
    // Staffer copilot (Direction B): a cached AI-synthesised cluster brief — one
    // short bilingual paragraph over all the linked tickets' ai_facts, so staff
    // read a 42-report cluster as a sentence, not 42 rows. Read-only, never sent
    // to a citizen. clusterBriefCount records the reportCount the brief was built
    // at, so it's shown as fresh only while the cluster hasn't grown/shrunk since
    // (a stale brief invites a one-tap refresh). All null until a staffer asks.
    clusterBrief: text("cluster_brief"),
    clusterBriefAt: timestamp("cluster_brief_at", { withTimezone: true }),
    clusterBriefCount: integer("cluster_brief_count"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("issues_status_idx").on(t.status),
    index("issues_category_ward_idx").on(t.category, t.ward),
  ],
);

// --- Ticket --------------------------------------------------------------
// One citizen report. Gets its own quotable reference code (TN-####). Links to
// an Issue when merged. Audio is retained forever, never deleted on transcript
// edit — the recording is the record, the transcript is derived data.
export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    referenceCode: text("reference_code").notNull().unique(), // "TN-2451"
    citizenId: uuid("citizen_id")
      .notNull()
      .references(() => citizens.id),
    issueId: uuid("issue_id").references(() => issues.id), // set when merged
    rawText: text("raw_text"), // if typed
    audioUrl: text("audio_url"), // if voice; retained, never deleted
    transcript: text("transcript"),
    transcriptEdited: boolean("transcript_edited").notNull().default(false),
    asrConfidence: doublePrecision("asr_confidence"),
    languageDetected: text("language_detected"), // ta | ta_latn | en | mixed
    category: text("category").notNull(),
    categorySource: text("category_source").notNull().default("auto"), // auto | staff
    urgency: text("urgency").notNull().default("normal"),
    // Semantic intake (A1): the classifier's one-line summary + extracted facts.
    // Null when the keyword fallback ran (INTAKE_LLM off, or the model failed).
    aiSummary: text("ai_summary"),
    aiFacts: jsonb("ai_facts").$type<GrievanceFacts>(),
    status: text("status").notNull().default("received"),
    closeReason: text("close_reason"),
    ward: text("ward"), // WardKey; free text in the PRD sketch, fixed list here
    needsReview: boolean("needs_review").notNull().default(false), // low ASR conf or truncated
    truncated: boolean("truncated").notNull().default(false), // voice > 120s
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("tickets_issue_idx").on(t.issueId),
    index("tickets_citizen_idx").on(t.citizenId),
    index("tickets_needs_review_idx").on(t.needsReview),
  ],
);

// --- TicketAttachment ----------------------------------------------------
// Photos a citizen sends with (or after) a report. One-to-many: a ticket can
// carry the original photo plus follow-up photos. Kept in its own table (not a
// column on tickets) so it stays append-only, mirroring the "media is the
// record, never deleted" rule. `storageUrl` is a Supabase Storage public URL
// when live, or a stub:///meta:// placeholder offline / pre-Storage (only
// http(s) URLs render in the dashboard).
export const ticketAttachments = pgTable(
  "ticket_attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id),
    kind: text("kind").notNull().default("image"), // image (audio stays on tickets.audio_url)
    storageUrl: text("storage_url").notNull(),
    mimeType: text("mime_type"),
    caption: text("caption"), // citizen's photo caption, if any
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ticket_attachments_ticket_idx").on(t.ticketId)],
);

// --- StatusEvent ---------------------------------------------------------
// Append-only log of every Issue status change. Needed to compute
// time-to-first-response; you cannot reconstruct history from a mutable field.
export const statusEvents = pgTable(
  "status_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id),
    fromStatus: text("from_status"), // nullable on first event
    toStatus: text("to_status").notNull(),
    changedBy: text("changed_by").notNull(), // "staff" | "system"
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("status_events_issue_idx").on(t.issueId)],
);

// --- OutboundMessage -----------------------------------------------------
// Every message sent to a citizen, logged separately so we can prove what was
// sent when a citizen says they were never told.
export const outboundMessages = pgTable(
  "outbound_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id),
    templateKey: text("template_key").notNull(),
    renderedBody: text("rendered_body").notNull(),
    deliveryStatus: text("delivery_status").notNull().default("queued"), // queued|sent|delivered|failed
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("outbound_ticket_idx").on(t.ticketId)],
);

// --- PendingIntake -------------------------------------------------------
// Locality-first ticketing (docs/ideas/locality-first-ticketing.md): a ticket
// is never created without a location. When a BRAND-NEW citizen's grievance
// can't be located (no reuse, no auto-match), we do NOT mint a ticket — we hold
// the fully-prepared grievance HERE, acknowledge it (no TN yet), and ask their
// locality. On their answer we create the located ticket from this row (minting
// the TN then) and delete the row. This is deliberately NOT a ticket: no
// reference code, absent from the ticket/issue space, so no locality-less ticket
// ever exists. An unanswered row is the "pending location" tail staff can see
// and locate — nothing is silently lost. Stores the resolved grievance content
// (already-fetched media URLs, already-run ASR) so conversion re-fetches nothing.
export const pendingIntakes = pgTable(
  "pending_intakes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    citizenId: uuid("citizen_id")
      .notNull()
      .references(() => citizens.id),
    kind: text("kind").notNull(), // text | voice | image
    rawText: text("raw_text"), // typed body or photo caption
    audioUrl: text("audio_url"), // voice: already stored, carried onto the ticket
    transcript: text("transcript"), // voice: ASR already run at pending time
    asrConfidence: doublePrecision("asr_confidence"),
    languageDetected: text("language_detected"),
    imageStorageUrl: text("image_storage_url"), // image: already fetched+stored
    imageMime: text("image_mime"),
    imageCaption: text("image_caption"),
    category: text("category").notNull(),
    urgency: text("urgency").notNull().default("normal"),
    // Semantic intake (A1): carried through the pending path so a held grievance
    // keeps its classifier summary/facts when it's finally minted into a ticket.
    aiSummary: text("ai_summary"),
    aiFacts: jsonb("ai_facts").$type<GrievanceFacts>(),
    needsReview: boolean("needs_review").notNull().default(false),
    truncated: boolean("truncated").notNull().default(false),
    // How many times the citizen has answered the locality question without a
    // match. We re-offer the tap-list on each miss instead of giving up after one
    // (a voice-first user needs several tries at a bare village name); after
    // MAX_LOCATION_ATTEMPTS we hand the row to staff so they're not looped forever.
    locationAttempts: integer("location_attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("pending_intakes_citizen_idx").on(t.citizenId)],
);

// --- Counter -------------------------------------------------------------
// Persistent counter for TN-#### reference codes. Kept in its own table so a
// demo reset can clear all data WITHOUT rewinding the counter — IDs are never
// reused, including after a reset.
export const counters = pgTable("counters", {
  name: text("name").primaryKey(), // e.g. "ticket_reference"
  value: integer("value").notNull().default(0),
});
