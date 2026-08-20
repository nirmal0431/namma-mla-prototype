ALTER TABLE "issues" ADD COLUMN "cluster_brief" text;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "cluster_brief_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "cluster_brief_count" integer;