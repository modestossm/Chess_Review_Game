ALTER TABLE "ranking"."rating_history" ADD COLUMN "color" text;--> statement-breakpoint
ALTER TABLE "review"."reviews" ADD COLUMN "shared_ai_report" jsonb;