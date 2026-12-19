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

export const sharedAiReportSchema = z.object({
  headline: z.string().max(300),
  characterTags: z.array(z.string().max(80)).max(12),
  executiveSummary: z.string().max(6000),
  whiteAssessment: z.object({
    summary: z.string().max(2000),
    strength: z.string().max(800),
    weakness: z.string().max(800),
  }),
  blackAssessment: z.object({
    summary: z.string().max(2000),
    strength: z.string().max(800),
    weakness: z.string().max(800),
  }),
  phases: z
    .array(
      z.object({
        phase: z.enum(['opening', 'middlegame', 'endgame']),
        verdict: z.string().max(300),
        narrative: z.string().max(3000),
        keyLesson: z.string().max(1000),
      }),
    )
    .max(6),
  decisiveMoments: z
    .array(
      z.object({
        ply: z.number().int().min(1).max(1000),
        type: z.enum([
          'opening_deviation',
          'turning_point',
          'decisive_blunder',
          'missed_win',
          'brilliant_moment',
          'endgame_collapse',
        ]),
        title: z.string().max(300),
        impact: z.string().max(2000),
        betterIdea: z.string().max(1000).optional(),
      }),
    )
    .max(20),
  moveNotes: z
    .array(
      z.object({
        ply: z.number().int().min(1).max(1000),
        contextNote: z.string().max(2000),
        connectionToGame: z.string().max(1000).optional(),
      }),
    )
    .max(500),
  references: z.object({
    openingNote: z.string().max(2000).optional(),
    techniques: z
      .array(
        z.object({
          id: z.string().max(100).optional(),
          name: z.string().max(200),
          explanation: z.string().max(1500),
          relatedPlies: z.array(z.number().int().min(1).max(1000)).max(20),
          source: z.enum(['curated', 'ai']),
        }),
      )
      .max(20),
    historicalGames: z
      .array(
        z.object({
          id: z.string().max(100).optional(),
          title: z.string().max(300),
          meta: z.string().max(300),
          connection: z.string().max(1500),
          takeaway: z.string().max(1000),
          source: z.enum(['curated', 'ai']),
        }),
      )
      .max(12),
  }),
  studyPlan: z
    .array(
      z.object({
        title: z.string().max(200),
        reason: z.string().max(1000),
        focusArea: z.enum(['opening', 'middlegame', 'endgame', 'tactics', 'calculation']),
      }),
    )
    .max(6),
  meta: z.object({
    model: z.string().max(160),
    provider: z.string().max(60),
    tone: z.enum(['didactic', 'casual']),
    coverageMode: z.enum(['hybrid', 'full']),
    locale: z.enum(['pt-BR', 'en']),
    reviewDepth: z.number().int().min(1).max(40),
    createdAt: z.string().max(64),
  }),
});

export type SharedAiReportPayload = z.infer<typeof sharedAiReportSchema>;

export interface StoredReviewRecord {
  id: string;
  gameId: string;
  shareId: string | null;
  isPublic: boolean;
  accuracyWhite: number | null;
  accuracyBlack: number | null;
  data: BasicGameReview;
  sharedAiReport?: SharedAiReportPayload | null;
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
  const rawData = row.data as BasicGameReview & { sharedAiReport?: SharedAiReportPayload | null };
  const { sharedAiReport, ...cleanReview } = rawData;
  return {
    id: row.id,
    gameId: row.gameId,
    shareId: row.shareId ?? null,
    isPublic: row.isPublic,
    accuracyWhite: row.accuracyWhite !== null ? Number(row.accuracyWhite) : null,
    accuracyBlack: row.accuracyBlack !== null ? Number(row.accuracyBlack) : null,
    data: cleanReview,
    sharedAiReport: sharedAiReport ?? null,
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
      .where(eq(reviews.gameId, gameId))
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
    aiReport?: SharedAiReportPayload | null,
  ): Promise<{ shareId: string | null; isPublic: boolean; hasSharedAiReport: boolean }> {
    const owned = await this.gamesGateway.verifyGameOwnership(gameId, userId);
    if (!owned) {
      throw new NotFoundError('Game not found', 'GAME_NOT_FOUND');
    }

    const [existing] = await this.db
      .select()
      .from(reviews)
      .where(eq(reviews.gameId, gameId))
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Review not found', 'REVIEW_NOT_FOUND');
    }

    const rawExisting = existing.data as BasicGameReview & {
      sharedAiReport?: SharedAiReportPayload | null;
    };
    const nextAiReport =
      aiReport !== undefined ? aiReport : (rawExisting.sharedAiReport ?? null);
    const nextData = {
      ...rawExisting,
      sharedAiReport: nextAiReport,
    } as BasicGameReview;

    const shareId = existing.shareId ?? (isPublic ? crypto.randomBytes(9).toString('base64url') : null);
    const [updated] = await this.db
      .update(reviews)
      .set({
        isPublic,
        shareId,
        data: nextData,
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
      hasSharedAiReport: Boolean(nextAiReport),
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
