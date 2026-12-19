import type { SharedAiReportPayload } from '@chess/contracts';
import type { BasicGameReview } from '@chess/review-core';
import { boolean, index, jsonb, numeric, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const reviewSchema = pgSchema('review');

export const reviews = reviewSchema.table(
  'reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    gameId: uuid('game_id').notNull().unique(),
    userId: uuid('user_id').notNull(),
    shareId: text('share_id').unique(),
    isPublic: boolean('is_public').notNull().default(false),
    accuracyWhite: numeric('accuracy_white', { precision: 5, scale: 2 }),
    accuracyBlack: numeric('accuracy_black', { precision: 5, scale: 2 }),
    data: jsonb('data').$type<BasicGameReview>().notNull(),
    sharedAiReport: jsonb('shared_ai_report').$type<SharedAiReportPayload | null>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_reviews_user_id').on(table.userId)],
);
