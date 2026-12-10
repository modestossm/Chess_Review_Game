import type { MoveRecord } from '@chess/chess-core';
import { index, integer, jsonb, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const realtimeSchema = pgSchema('realtime');

export const matches = realtimeSchema.table(
  'matches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomCode: text('room_code').notNull().unique(),
    kind: text('kind').notNull(), // 'private' | 'ranked'
    timeControlKey: text('time_control_key').notNull(),
    category: text('category').notNull(), // 'bullet' | 'blitz' | 'rapid' | 'casual'
    initialTimeMs: integer('initial_time_ms'),
    incrementMs: integer('increment_ms').notNull().default(0),
    status: text('status').notNull(), // 'waiting' | 'in_progress' | 'aborted' | 'finished' | 'abandoned'
    result: text('result').notNull().default('*'),
    terminationReason: text('termination_reason'),
    whiteUserId: uuid('white_user_id'),
    whiteGuestId: text('white_guest_id'),
    whiteName: text('white_name').notNull(),
    blackUserId: uuid('black_user_id'),
    blackGuestId: text('black_guest_id'),
    blackName: text('black_name'),
    startingFen: text('starting_fen').notNull(),
    currentFen: text('current_fen').notNull(),
    pgn: text('pgn').notNull().default(''),
    movesJson: jsonb('moves_json').$type<MoveRecord[]>().notNull().default([]),
    whiteTimeMs: integer('white_time_ms'),
    blackTimeMs: integer('black_time_ms'),
    turn: text('turn').notNull().default('w'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    rematchMatchId: uuid('rematch_match_id'),
    savedGameId: uuid('saved_game_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_matches_status').on(table.status)],
);
