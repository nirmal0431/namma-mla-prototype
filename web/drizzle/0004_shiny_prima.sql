CREATE TABLE "pending_intakes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"citizen_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"raw_text" text,
	"audio_url" text,
	"transcript" text,
	"asr_confidence" double precision,
	"language_detected" text,
	"image_storage_url" text,
	"image_mime" text,
	"image_caption" text,
	"category" text NOT NULL,
	"urgency" text DEFAULT 'normal' NOT NULL,
	"needs_review" boolean DEFAULT false NOT NULL,
	"truncated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "citizens" ADD COLUMN "awaiting_pending_intake_id" uuid;--> statement-breakpoint
ALTER TABLE "pending_intakes" ADD CONSTRAINT "pending_intakes_citizen_id_citizens_id_fk" FOREIGN KEY ("citizen_id") REFERENCES "public"."citizens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pending_intakes_citizen_idx" ON "pending_intakes" USING btree ("citizen_id");