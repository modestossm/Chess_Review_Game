import { desc } from 'drizzle-orm';
import { index, integer, pgSchema, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const rankingSchema = pgSchema('ranking');

export const ratings = rankingSchema.table(
  'ratings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull(),
    category: text('category').notNull(), // 'bullet' | 'blitz' | 'rapid'
    elo: integer('elo').notNull().default(1200),
    gamesPlayed: integer('games_played').notNull().default(0),
    wins: integer('wins').notNull().default(0),
    losses: integer('losses').notNull().default(0),
    draws: integer('draws').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('idx_ratings_user_category').on(table.userId, table.category)],
);

export const ratingHistory = rankingSchema.table(
  'rating_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull(),
    matchId: uuid('match_id').notNull(),
    category: text('category').notNull(),
    color: text('color'), // 'w' | 'b'
    eloBefore: integer('elo_before').notNull(),
    eloAfter: integer('elo_after').notNull(),
    delta: integer('delta').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_rating_history_user_created').on(table.userId, desc(table.createdAt))],
);
