import { and, count, desc, eq } from 'drizzle-orm';
import type { ServerDb } from '../../shared/db.js';
import { NotFoundError } from '../../shared/errors.js';
import type { EventBus } from '../../shared/events.js';
import { games } from './schema.js';

export interface GameRecord {
  id: string;
  userId: string;
  clientId: string | null;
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
  reviewStatus: string;
  playedAt: string;
  createdAt: string;
}

export interface PublicGameSummary {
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
}

export interface CreateGameInput {
  clientId?: string;
  white: string;
  black: string;
  result: string;
  pgn: string;
  startingFen: string;
  finalFen: string;
  mode: string;
  source?: string;
  humanColor?: string | null;
  botElo?: number | null;
  playedAt?: string;
}

export interface GameStats {
  totalGames: number;
  reviewedGames: number;
  wins: number;
  losses: number;
  draws: number;
  byMode: Record<string, number>;
}

export interface GamesPublicApi {
  verifyGameOwnership(gameId: string, userId: string): Promise<boolean>;
  getGameMetadataById(gameId: string): Promise<PublicGameSummary | null>;
  markReviewStatus(gameId: string, status: 'pending' | 'completed'): Promise<void>;
}

function toGameRecord(row: typeof games.$inferSelect): GameRecord {
  return {
    id: row.id,
    userId: row.userId,
    clientId: row.clientId ?? null,
    white: row.white,
    black: row.black,
    result: row.result,
    pgn: row.pgn,
    startingFen: row.startingFen,
    finalFen: row.finalFen,
    mode: row.mode,
    source: row.source,
    humanColor: row.humanColor ?? null,
    botElo: row.botElo ?? null,
    reviewStatus: row.reviewStatus,
    playedAt: row.playedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function toPublicSummary(row: typeof games.$inferSelect): PublicGameSummary {
  return {
    id: row.id,
    white: row.white,
    black: row.black,
    result: row.result,
    pgn: row.pgn,
    startingFen: row.startingFen,
    finalFen: row.finalFen,
    mode: row.mode,
    source: row.source,
    humanColor: row.humanColor ?? null,
    botElo: row.botElo ?? null,
    playedAt: row.playedAt.toISOString(),
  };
}

export class GamesService implements GamesPublicApi {
  constructor(
    private readonly db: ServerDb,
    private readonly eventBus: EventBus,
  ) {
    this.eventBus.on('review.saved', async ({ gameId }) => {
      await this.markReviewStatus(gameId, 'completed');
    });
  }

  async createGame(userId: string, input: CreateGameInput): Promise<{ game: GameRecord; created: boolean }> {
    if (input.clientId) {
      const [existing] = await this.db
        .select()
        .from(games)
        .where(and(eq(games.userId, userId), eq(games.clientId, input.clientId)))
        .limit(1);

      if (existing) {
        return { game: toGameRecord(existing), created: false };
      }
    }

    const playedAtDate = input.playedAt ? new Date(input.playedAt) : new Date();
    const validPlayedAt = Number.isNaN(playedAtDate.getTime()) ? new Date() : playedAtDate;

    const [inserted] = await this.db
      .insert(games)
      .values({
        userId,
        clientId: input.clientId ?? null,
        white: input.white,
        black: input.black,
        result: input.result,
        pgn: input.pgn,
        startingFen: input.startingFen,
        finalFen: input.finalFen,
        mode: input.mode,
        source: input.source ?? 'local',
        humanColor: input.humanColor ?? null,
        botElo: input.botElo ?? null,
        reviewStatus: 'pending',
        playedAt: validPlayedAt,
      })
      .returning();

    if (!inserted) {
      throw new Error('Failed to insert game');
    }

    return { game: toGameRecord(inserted), created: true };
  }

  async importBatch(
    userId: string,
    items: CreateGameInput[],
  ): Promise<{ imported: number; skipped: number; games: GameRecord[] }> {
    const resultGames: GameRecord[] = [];
    let imported = 0;
    let skipped = 0;

    for (const item of items) {
      const { game, created } = await this.createGame(userId, item);
      resultGames.push(game);
      if (created) {
        imported += 1;
      } else {
        skipped += 1;
      }
    }

    return { imported, skipped, games: resultGames };
  }

  async listGames(
    userId: string,
    options: { limit: number; offset: number; mode?: string },
  ): Promise<{ games: GameRecord[]; total: number }> {
    const whereClause = options.mode
      ? and(eq(games.userId, userId), eq(games.mode, options.mode))
      : eq(games.userId, userId);

    const rows = await this.db
      .select()
      .from(games)
      .where(whereClause)
      .orderBy(desc(games.playedAt), desc(games.createdAt))
      .limit(options.limit)
      .offset(options.offset);

    const [totalRow] = await this.db
      .select({ value: count() })
      .from(games)
      .where(whereClause);

    return {
      games: rows.map(toGameRecord),
      total: Number(totalRow?.value ?? 0),
    };
  }

  async getGame(userId: string, gameId: string): Promise<GameRecord> {
    const [row] = await this.db
      .select()
      .from(games)
      .where(and(eq(games.id, gameId), eq(games.userId, userId)))
      .limit(1);

    if (!row) {
      throw new NotFoundError('Game not found', 'GAME_NOT_FOUND');
    }

    return toGameRecord(row);
  }

  async deleteGame(userId: string, gameId: string): Promise<void> {
    const [deleted] = await this.db
      .delete(games)
      .where(and(eq(games.id, gameId), eq(games.userId, userId)))
      .returning({ id: games.id });

    if (!deleted) {
      throw new NotFoundError('Game not found', 'GAME_NOT_FOUND');
    }

    await this.eventBus.emit('game.deleted', { gameId, userId });
  }

  async getStats(userId: string): Promise<GameStats> {
    const rows = await this.db
      .select({
        mode: games.mode,
        result: games.result,
        humanColor: games.humanColor,
        reviewStatus: games.reviewStatus,
      })
      .from(games)
      .where(eq(games.userId, userId));

    let wins = 0;
    let losses = 0;
    let draws = 0;
    let reviewedGames = 0;
    const byMode: Record<string, number> = {};

    for (const row of rows) {
      byMode[row.mode] = (byMode[row.mode] ?? 0) + 1;
      if (row.reviewStatus === 'completed') {
        reviewedGames += 1;
      }
      if (row.result === '1/2-1/2') {
        draws += 1;
      } else if (row.humanColor === 'w') {
        if (row.result === '1-0') wins += 1;
        else if (row.result === '0-1') losses += 1;
      } else if (row.humanColor === 'b') {
        if (row.result === '0-1') wins += 1;
        else if (row.result === '1-0') losses += 1;
      }
    }

    return {
      totalGames: rows.length,
      reviewedGames,
      wins,
      losses,
      draws,
      byMode,
    };
  }

  async verifyGameOwnership(gameId: string, userId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: games.id })
      .from(games)
      .where(and(eq(games.id, gameId), eq(games.userId, userId)))
      .limit(1);
    return Boolean(row);
  }

  async getGameMetadataById(gameId: string): Promise<PublicGameSummary | null> {
    const [row] = await this.db
      .select()
      .from(games)
      .where(eq(games.id, gameId))
      .limit(1);
    return row ? toPublicSummary(row) : null;
  }

  async markReviewStatus(gameId: string, status: 'pending' | 'completed'): Promise<void> {
    await this.db
      .update(games)
      .set({ reviewStatus: status })
      .where(eq(games.id, gameId));
  }
}
