CREATE SCHEMA "ranking";
--> statement-breakpoint
CREATE SCHEMA "realtime";
--> statement-breakpoint
CREATE TABLE "ranking"."rating_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"match_id" uuid NOT NULL,
	"category" text NOT NULL,
	"elo_before" integer NOT NULL,
	"elo_after" integer NOT NULL,
	"delta" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ranking"."ratings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"category" text NOT NULL,
	"elo" integer DEFAULT 1200 NOT NULL,
	"games_played" integer DEFAULT 0 NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"losses" integer DEFAULT 0 NOT NULL,
	"draws" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "realtime"."matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_code" text NOT NULL,
	"kind" text NOT NULL,
	"time_control_key" text NOT NULL,
	"category" text NOT NULL,
	"initial_time_ms" integer,
	"increment_ms" integer DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"result" text DEFAULT '*' NOT NULL,
	"termination_reason" text,
	"white_user_id" uuid,
	"white_guest_id" text,
	"white_name" text NOT NULL,
	"black_user_id" uuid,
	"black_guest_id" text,
	"black_name" text,
	"starting_fen" text NOT NULL,
	"current_fen" text NOT NULL,
	"pgn" text DEFAULT '' NOT NULL,
	"moves_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"white_time_ms" integer,
	"black_time_ms" integer,
	"turn" text DEFAULT 'w' NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"rematch_match_id" uuid,
	"saved_game_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "matches_room_code_unique" UNIQUE("room_code")
);
--> statement-breakpoint
ALTER TABLE "games"."games" ADD COLUMN "opponent_user_id" uuid;--> statement-breakpoint
ALTER TABLE "games"."games" ADD COLUMN "match_id" uuid;--> statement-breakpoint
CREATE INDEX "idx_rating_history_user_created" ON "ranking"."rating_history" USING btree ("user_id","created_at" desc);--> statement-breakpoint
CREATE UNIQUE INDEX "idx_ratings_user_category" ON "ranking"."ratings" USING btree ("user_id","category");--> statement-breakpoint
CREATE INDEX "idx_matches_status" ON "realtime"."matches" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_games_opponent_created" ON "games"."games" USING btree ("opponent_user_id","created_at" desc);--> statement-breakpoint
CREATE UNIQUE INDEX "idx_games_match_id" ON "games"."games" USING btree ("match_id") WHERE "games"."games"."match_id" IS NOT NULL;