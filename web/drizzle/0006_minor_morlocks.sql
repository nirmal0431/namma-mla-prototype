ALTER TABLE "pending_intakes" ADD COLUMN "ai_summary" text;--> statement-breakpoint
ALTER TABLE "pending_intakes" ADD COLUMN "ai_facts" jsonb;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "ai_summary" text;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "ai_facts" jsonb;