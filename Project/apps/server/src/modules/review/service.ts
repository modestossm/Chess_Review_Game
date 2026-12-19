import crypto from 'node:crypto';
import {
  basicGameReviewSchema,
  sharedAiReportSchema,
  type SharedAiReportPayload,
  type StoredReviewRecordDto,
} from '@chess/contracts';
import type { BasicGameReview } from '@chess/review-core';
import { and, eq } from 'drizzle-orm';
import type { ServerDb } from '../../shared/db.js';
import { NotFoundError } from '../../shared/errors.js';
import type { EventBus } from '../../shared/events.js';
import { reviews } from './schema.js';

export { basicGameReviewSchema, sharedAiReportSchema, type SharedAiReportPayload };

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

export type StoredReviewRecord = StoredReviewRecordDto;

function toStoredReview(row: typeof reviews.$inferSelect): StoredReviewRecord {
  const rawData = row.data as BasicGameReview & { sharedAiReport?: SharedAiReportPayload | null };
  const { sharedAiReport: legacySharedAiReport, ...cleanReview } = rawData;
  return {
    id: row.id,
    gameId: row.gameId,
    shareId: row.shareId ?? null,
    isPublic: row.isPublic,
    accuracyWhite: row.accuracyWhite !== null ? Number(row.accuracyWhite) : null,
    accuracyBlack: row.accuracyBlack !== null ? Number(row.accuracyBlack) : null,
    data: cleanReview,
    sharedAiReport: row.sharedAiReport ?? legacySharedAiReport ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class ReviewService {
  private readonly unsubscribeGameDeleted: () => void;

  constructor(
    private readonly db: ServerDb,
    private readonly gamesGateway: GamesGateway,
    private readonly eventBus: EventBus,
  ) {
    this.unsubscribeGameDeleted = this.eventBus.on('game.deleted', async ({ gameId }) => {
      await this.db.delete(reviews).where(eq(reviews.gameId, gameId));
    });
  }

  dispose(): void {
    this.unsubscribeGameDeleted();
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
      aiReport !== undefined
        ? aiReport
        : (existing.sharedAiReport ?? rawExisting.sharedAiReport ?? null);

    const shareId =
      existing.shareId ?? (isPublic ? crypto.randomBytes(9).toString('base64url') : null);
    const [updated] = await this.db
      .update(reviews)
      .set({
        isPublic,
        shareId,
        sharedAiReport: nextAiReport,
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
}
