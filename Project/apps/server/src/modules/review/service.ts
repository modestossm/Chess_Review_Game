import crypto from 'node:crypto';
import type { BasicGameReview } from '@chess/review-core';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { ServerDb } from '../../shared/db.js';
import { NotFoundError } from '../../shared/errors.js';
import type { EventBus } from '../../shared/events.js';
import { reviews } from './schema.js';

export interface GamesGateway {
  verifyGameOwnership(gameId: string, userId: string): Promise<boolean>;
  getGameMetadataById(gameId: string): Promise<{
    id: string;
    white: string;
    black: string;
    result: string;
    pgn: string;
    startingFen: string;
    finalFen: string;
    mode: string;
    source: string;
    humanColor: string | null;
    botElo: number | null;
    playedAt: string;
  } | null>;
}

export interface StoredReviewRecord {
  id: string;
  gameId: string;
  shareId: string | null;
  isPublic: boolean;
  accuracyWhite: number | null;
  accuracyBlack: number | null;
  data: BasicGameReview;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewPublicApi {
  getReviewByGameId(gameId: string): Promise<StoredReviewRecord | null>;
}

const scoreSchema = z.object({
  type: z.enum(['cp', 'mate']),
  value: z.number(),
});

const reviewedMoveSchema = z.object({
  ply: z.number().int().min(1),
  moveNumber: z.number().int().min(1),
  color: z.enum(['w', 'b']),
  san: z.string(),
  uci: z.string(),
  fenBefore: z.string(),
  fenAfter: z.string(),
  bestMoveUci: z.string().nullable(),
  bestMoveSan: z.string().nullable().optional(),
  pvUci: z.array(z.string()).optional(),
  pvSan: z.array(z.string()).optional(),
  secondBestUci: z.string().nullable().optional(),
  secondBestWin: z.number().nullable().optional(),
  evalBefore: scoreSchema,
  evalAfter: scoreSchema,
  winBefore: z.number(),
  winAfter: z.number(),
  winLoss: z.number(),
  accuracy: z.number(),
  category: z
    .enum([
      'book',
      'brilliant',
      'great',
      'best',
      'excellent',
      'good',
      'inaccuracy',
      'mistake',
      'blunder',
      'miss',
    ])
    .optional(),
  phase: z.enum(['opening', 'middlegame', 'endgame']).optional(),
  tacticalFacts: z.array(z.any()).optional(),
});

export const basicGameReviewSchema = z.object({
  depth: z.number().int().min(1).max(40),
  multiPv: z.number().int().min(1).max(10).optional(),
  analyzedAt: z.string(),
  accuracyWhite: z.number().min(0).max(100),
  accuracyBlack: z.number().min(0).max(100),
  opening: z
    .object({
      eco: z.string(),
      name: z.string(),
      ply: z.number().int().optional(),
    })
    .nullable()
    .optional(),
  phaseAccuracyWhite: z.record(z.any()).optional(),
  phaseAccuracyBlack: z.record(z.any()).optional(),
  estimatedRatingWhite: z.number().optional(),
  estimatedRatingBlack: z.number().optional(),
  keyMomentPlies: z.array(z.number()).optional(),
  turningPointPly: z.number().nullable().optional(),
  summaryWhite: z.record(z.number()).optional(),
  summaryBlack: z.record(z.number()).optional(),
  moves: z.array(reviewedMoveSchema),
  evalGraph: z.array(z.any()),
  worstMovesAll: z.array(z.any()),
  worstMovesWhite: z.array(z.any()),
  worstMovesBlack: z.array(z.any()),
});

function toStoredReview(row: typeof reviews.$inferSelect): StoredReviewRecord {
  return {
    id: row.id,
    gameId: row.gameId,
    shareId: row.shareId ?? null,
    isPublic: row.isPublic,
    accuracyWhite: row.accuracyWhite !== null ? Number(row.accuracyWhite) : null,
    accuracyBlack: row.accuracyBlack !== null ? Number(row.accuracyBlack) : null,
    data: row.data,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class ReviewService implements ReviewPublicApi {
  constructor(
    private readonly db: ServerDb,
    private readonly gamesGateway: GamesGateway,
    private readonly eventBus: EventBus,
  ) {
    this.eventBus.on('game.deleted', async ({ gameId }) => {
      await this.db.delete(reviews).where(eq(reviews.gameId, gameId));
    });
  }

  async saveReview(
    userId: string,
    gameId: string,
    data: BasicGameReview,
  ): Promise<StoredReviewRecord> {
    const owned = await this.gamesGateway.verifyGameOwnership(gameId, userId);
    if (!owned) {
      throw new NotFoundError('Game not found', 'GAME_NOT_FOUND');
    }

    const now = new Date();
    const accW = data.accuracyWhite.toFixed(2);
    const accB = data.accuracyBlack.toFixed(2);

    const [upserted] = await this.db
      .insert(reviews)
      .values({
        gameId,
        userId,
        accuracyWhite: accW,
        accuracyBlack: accB,
        data,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: reviews.gameId,
        set: {
          accuracyWhite: accW,
          accuracyBlack: accB,
          data,
          updatedAt: now,
        },
      })
      .returning();

    if (!upserted) {
      throw new Error('Failed to save review');
    }

    await this.eventBus.emit('review.saved', {
      gameId,
      userId,
      reviewId: upserted.id,
    });

    return toStoredReview(upserted);
  }

  async getReview(userId: string, gameId: string): Promise<StoredReviewRecord> {
    const owned = await this.gamesGateway.verifyGameOwnership(gameId, userId);
    if (!owned) {
      throw new NotFoundError('Game not found', 'GAME_NOT_FOUND');
    }

    const [row] = await this.db
      .select()
      .from(reviews)
      .where(and(eq(reviews.gameId, gameId), eq(reviews.userId, userId)))
      .limit(1);

    if (!row) {
      throw new NotFoundError('Review not found', 'REVIEW_NOT_FOUND');
    }

    return toStoredReview(row);
  }

  async setShare(
    userId: string,
    gameId: string,
    isPublic: boolean,
  ): Promise<{ shareId: string | null; isPublic: boolean }> {
    const owned = await this.gamesGateway.verifyGameOwnership(gameId, userId);
    if (!owned) {
      throw new NotFoundError('Game not found', 'GAME_NOT_FOUND');
    }

    const [existing] = await this.db
      .select()
      .from(reviews)
      .where(and(eq(reviews.gameId, gameId), eq(reviews.userId, userId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Review not found', 'REVIEW_NOT_FOUND');
    }

    const shareId = existing.shareId ?? (isPublic ? crypto.randomBytes(9).toString('base64url') : null);
    const [updated] = await this.db
      .update(reviews)
      .set({
        isPublic,
        shareId,
        updatedAt: new Date(),
      })
      .where(eq(reviews.id, existing.id))
      .returning();

    if (!updated) {
      throw new Error('Failed to update share settings');
    }

    return {
      shareId: updated.shareId ?? null,
      isPublic: updated.isPublic,
    };
  }

  async getSharedReview(shareId: string): Promise<{
    game: NonNullable<Awaited<ReturnType<GamesGateway['getGameMetadataById']>>>;
    review: StoredReviewRecord;
  }> {
    const [row] = await this.db
      .select()
      .from(reviews)
      .where(and(eq(reviews.shareId, shareId), eq(reviews.isPublic, true)))
      .limit(1);

    if (!row) {
      throw new NotFoundError('Shared review not found', 'SHARED_REVIEW_NOT_FOUND');
    }

    const game = await this.gamesGateway.getGameMetadataById(row.gameId);
    if (!game) {
      throw new NotFoundError('Game not found', 'GAME_NOT_FOUND');
    }

    return {
      game,
      review: toStoredReview(row),
    };
  }

  async getReviewByGameId(gameId: string): Promise<StoredReviewRecord | null> {
    const [row] = await this.db
      .select()
      .from(reviews)
      .where(eq(reviews.gameId, gameId))
      .limit(1);
    return row ? toStoredReview(row) : null;
  }
}
