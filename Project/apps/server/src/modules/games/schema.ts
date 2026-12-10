import { desc, sql } from 'drizzle-orm';
import { index, integer, pgSchema, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const gamesSchema = pgSchema('games');

export const games = gamesSchema.table(
  'games',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull(),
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
    uniqueIndex('idx_games_user_client_id')
      .on(table.userId, table.clientId)
      .where(sql`${table.clientId} IS NOT NULL`),
  ],
);
