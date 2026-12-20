import { desc, sql } from 'drizzle-orm';
import {
  index,
  integer,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const gamesSchema = pgSchema('games');

export const games = gamesSchema.table(
  'games',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull(),
    opponentUserId: uuid('opponent_user_id'),
    matchId: uuid('match_id'),
    clientId: text('client_id'),
    white: text('white').notNull(),
    black: text('black').notNull(),
    result: text('result').notNull(),
    pgn: text('pgn').notNull(),
    startingFen: text('starting_fen').notNull(),
    finalFen: text('final_fen').notNull(),
    mode: text('mode').notNull(),
    source: text('source').notNull().default('local'),
    humanColor: text('human_color'),
    botElo: integer('bot_elo'),
    reviewStatus: text('review_status').notNull().default('pending'),
    playedAt: timestamp('played_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_games_user_created').on(table.userId, desc(table.createdAt)),
    index('idx_games_opponent_created').on(table.opponentUserId, desc(table.createdAt)),
    uniqueIndex('idx_games_user_client_id')
      .on(table.userId, table.clientId)
      .where(sql`${table.clientId} IS NOT NULL`),
    uniqueIndex('idx_games_match_id')
      .on(table.matchId)
      .where(sql`${table.matchId} IS NOT NULL`),
  ],
);

export const gameFavorites = gamesSchema.table(
  'game_favorites',
  {
    userId: uuid('user_id').notNull(),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.gameId] }),
    index('idx_game_favorites_user_created').on(table.userId, desc(table.createdAt)),
  ],
);
