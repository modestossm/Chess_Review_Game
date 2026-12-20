import { and, count, desc, eq, or, sql } from 'drizzle-orm';
import type { ServerDb } from '../../shared/db.js';
import { NotFoundError } from '../../shared/errors.js';
import type { EventBus } from '../../shared/events.js';
import { gameFavorites, games } from './schema.js';

export interface GameRecord {
  id: string;
  userId: string;
  opponentUserId: string | null;
  matchId: string | null;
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
  isFavorite: boolean;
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
  isFavorite?: boolean;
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

export interface CreateOnlineGameInput {
  matchId: string;
  whiteUserId: string | null;
  blackUserId: string | null;
  white: string;
  black: string;
  result: string;
  pgn: string;
  startingFen: string;
  finalFen: string;
  playedAt?: string;
}

export interface GamesPublicApi {
  verifyGameOwnership(gameId: string, userId: string): Promise<boolean>;
  getGameMetadataById(gameId: string): Promise<PublicGameSummary | null>;
  createOnlineGame(input: CreateOnlineGameInput): Promise<GameRecord | null>;
}

function toGameRecord(
  row: typeof games.$inferSelect,
  viewerUserId?: string,
  isFavorite = false,
): GameRecord {
  let humanColor = row.humanColor ?? null;
  if (viewerUserId && row.mode === 'online') {
    if (row.opponentUserId === viewerUserId) {
      // Primary userId is the white player when both exist, or whoever was primary.
      // Flip relative perspective when viewer is the secondary opponentUserId.
      humanColor = humanColor === 'w' ? 'b' : humanColor === 'b' ? 'w' : null;
    }
  }
  return {
    id: row.id,
    userId: row.userId,
    opponentUserId: row.opponentUserId ?? null,
    matchId: row.matchId ?? null,
    clientId: row.clientId ?? null,
    white: row.white,
    black: row.black,
    result: row.result,
    pgn: row.pgn,
    startingFen: row.startingFen,
    finalFen: row.finalFen,
    mode: row.mode,
    source: row.source,
    humanColor,
    botElo: row.botElo ?? null,
    reviewStatus: row.reviewStatus,
    isFavorite,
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

type DbLike = Pick<ServerDb, 'select' | 'insert'>;

export class GamesService implements GamesPublicApi {
  private readonly unsubscribeReviewSaved: () => void;

  constructor(
    private readonly db: ServerDb,
    private readonly eventBus: EventBus,
  ) {
    this.unsubscribeReviewSaved = this.eventBus.on('review.saved', async ({ gameId }) => {
      await this.markReviewStatus(gameId, 'completed');
    });
  }

  dispose(): void {
    this.unsubscribeReviewSaved();
  }

  private async createGameWithDb(
    db: DbLike,
    userId: string,
    input: CreateGameInput,
  ): Promise<{ game: GameRecord; created: boolean }> {
    if (input.clientId) {
      const [existing] = await db
        .select()
        .from(games)
        .where(and(eq(games.userId, userId), eq(games.clientId, input.clientId)))
        .limit(1);

      if (existing) {
        if (input.isFavorite === true) {
          await db
            .insert(gameFavorites)
            .values({ userId, gameId: existing.id })
            .onConflictDoNothing();
          return { game: toGameRecord(existing, userId, true), created: false };
        }
        const [fav] = await db
          .select({ gameId: gameFavorites.gameId })
          .from(gameFavorites)
          .where(and(eq(gameFavorites.userId, userId), eq(gameFavorites.gameId, existing.id)))
          .limit(1);
        return { game: toGameRecord(existing, userId, Boolean(fav)), created: false };
      }
    }

    const playedAtDate = input.playedAt ? new Date(input.playedAt) : new Date();
    const validPlayedAt = Number.isNaN(playedAtDate.getTime()) ? new Date() : playedAtDate;

    const [inserted] = await db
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

    const shouldFavorite = input.isFavorite === true;
    if (shouldFavorite) {
      await db
        .insert(gameFavorites)
        .values({ userId, gameId: inserted.id })
        .onConflictDoNothing();
    }

    return { game: toGameRecord(inserted, userId, shouldFavorite), created: true };
  }

  async createGame(
    userId: string,
    input: CreateGameInput,
  ): Promise<{ game: GameRecord; created: boolean }> {
    if (input.isFavorite === true) {
      return this.db.transaction((tx) => this.createGameWithDb(tx, userId, input));
    }
    return this.createGameWithDb(this.db, userId, input);
  }

  async importBatch(
    userId: string,
    items: CreateGameInput[],
  ): Promise<{ imported: number; skipped: number; games: GameRecord[] }> {
    return this.db.transaction(async (tx) => {
      const resultGames: GameRecord[] = [];
      let imported = 0;
      let skipped = 0;

      for (const item of items) {
        const { game, created } = await this.createGameWithDb(tx, userId, item);
        resultGames.push(game);
        if (created) {
          imported += 1;
        } else {
          skipped += 1;
        }
      }

      return { imported, skipped, games: resultGames };
    });
  }

  async createOnlineGame(input: CreateOnlineGameInput): Promise<GameRecord | null> {
    if (!input.whiteUserId && !input.blackUserId) {
      return null;
    }

    const [existing] = await this.db
      .select()
      .from(games)
      .where(eq(games.matchId, input.matchId))
      .limit(1);

    if (existing) {
      return toGameRecord(existing);
    }

    const primaryUserId = input.whiteUserId ?? input.blackUserId!;
    const opponentUserId =
      input.whiteUserId && input.blackUserId && input.whiteUserId !== input.blackUserId
        ? input.blackUserId
        : null;
    const primaryHumanColor = input.whiteUserId ? 'w' : 'b';
    const playedAtDate = input.playedAt ? new Date(input.playedAt) : new Date();
    const validPlayedAt = Number.isNaN(playedAtDate.getTime()) ? new Date() : playedAtDate;

    const [inserted] = await this.db
      .insert(games)
      .values({
        userId: primaryUserId,
        opponentUserId,
        matchId: input.matchId,
        white: input.white,
        black: input.black,
        result: input.result,
        pgn: input.pgn,
        startingFen: input.startingFen,
        finalFen: input.finalFen,
        mode: 'online',
        source: 'online',
        humanColor: primaryHumanColor,
        reviewStatus: 'pending',
        playedAt: validPlayedAt,
      })
      .returning();

    if (!inserted) {
      throw new Error('Failed to insert online game');
    }

    return toGameRecord(inserted);
  }

  async listGames(
    userId: string,
    options: { limit: number; offset: number; mode?: string; favoritesOnly?: boolean },
  ): Promise<{ games: GameRecord[]; total: number }> {
    const participantClause = or(eq(games.userId, userId), eq(games.opponentUserId, userId));
    const whereClause = options.mode
      ? and(participantClause, eq(games.mode, options.mode))
      : participantClause;
    const favoriteJoinCondition = and(
      eq(gameFavorites.gameId, games.id),
      eq(gameFavorites.userId, userId),
    );

    if (options.favoritesOnly) {
      const rows = await this.db
        .select({ game: games })
        .from(games)
        .innerJoin(gameFavorites, favoriteJoinCondition)
        .where(whereClause)
        .orderBy(desc(games.playedAt), desc(games.createdAt))
        .limit(options.limit)
        .offset(options.offset);

      const [totalRow] = await this.db
        .select({ value: count() })
        .from(games)
        .innerJoin(gameFavorites, favoriteJoinCondition)
        .where(whereClause);

      return {
        games: rows.map((row) => toGameRecord(row.game, userId, true)),
        total: Number(totalRow?.value ?? 0),
      };
    }

    const rows = await this.db
      .select({ game: games, favoriteGameId: gameFavorites.gameId })
      .from(games)
      .leftJoin(gameFavorites, favoriteJoinCondition)
      .where(whereClause)
      .orderBy(desc(games.playedAt), desc(games.createdAt))
      .limit(options.limit)
      .offset(options.offset);

    const [totalRow] = await this.db
      .select({ value: count() })
      .from(games)
      .where(whereClause);

    return {
      games: rows.map((row) => toGameRecord(row.game, userId, Boolean(row.favoriteGameId))),
      total: Number(totalRow?.value ?? 0),
    };
  }

  async getGame(userId: string, gameId: string): Promise<GameRecord> {
    const [row] = await this.db
      .select({ game: games, favoriteGameId: gameFavorites.gameId })
      .from(games)
      .leftJoin(
        gameFavorites,
        and(eq(gameFavorites.gameId, games.id), eq(gameFavorites.userId, userId)),
      )
      .where(
        and(
          eq(games.id, gameId),
          or(eq(games.userId, userId), eq(games.opponentUserId, userId)),
        ),
      )
      .limit(1);

    if (!row) {
      throw new NotFoundError('Game not found', 'GAME_NOT_FOUND');
    }

    return toGameRecord(row.game, userId, Boolean(row.favoriteGameId));
  }

  async setFavorite(
    userId: string,
    gameId: string,
    isFavorite: boolean,
  ): Promise<{ gameId: string; isFavorite: boolean }> {
    const hasAccess = await this.verifyGameOwnership(gameId, userId);
    if (!hasAccess) {
      throw new NotFoundError('Game not found', 'GAME_NOT_FOUND');
    }

    if (isFavorite) {
      await this.db
        .insert(gameFavorites)
        .values({ userId, gameId })
        .onConflictDoNothing();
    } else {
      await this.db
        .delete(gameFavorites)
        .where(and(eq(gameFavorites.userId, userId), eq(gameFavorites.gameId, gameId)));
    }

    return { gameId, isFavorite };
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
    const participantClause = or(eq(games.userId, userId), eq(games.opponentUserId, userId));

    const effectiveColorSql = sql`CASE
      WHEN ${games.mode} = 'online' AND ${games.opponentUserId} = ${userId} THEN
        CASE WHEN ${games.humanColor} = 'w' THEN 'b' WHEN ${games.humanColor} = 'b' THEN 'w' ELSE NULL END
      ELSE ${games.humanColor}
    END`;

    const [agg] = await this.db
      .select({
        totalGames: sql<number>`count(*)::int`,
        reviewedGames: sql<number>`count(*) filter (where ${games.reviewStatus} = 'completed')::int`,
        draws: sql<number>`count(*) filter (where ${games.result} = '1/2-1/2')::int`,
        wins: sql<number>`count(*) filter (where (${effectiveColorSql} = 'w' and ${games.result} = '1-0') or (${effectiveColorSql} = 'b' and ${games.result} = '0-1'))::int`,
        losses: sql<number>`count(*) filter (where (${effectiveColorSql} = 'w' and ${games.result} = '0-1') or (${effectiveColorSql} = 'b' and ${games.result} = '1-0'))::int`,
      })
      .from(games)
      .where(participantClause);

    const modeRows = await this.db
      .select({
        mode: games.mode,
        total: sql<number>`count(*)::int`,
      })
      .from(games)
      .where(participantClause)
      .groupBy(games.mode);

    const byMode: Record<string, number> = {};
    for (const row of modeRows) {
      byMode[row.mode] = Number(row.total);
    }

    return {
      totalGames: Number(agg?.totalGames ?? 0),
      reviewedGames: Number(agg?.reviewedGames ?? 0),
      wins: Number(agg?.wins ?? 0),
      losses: Number(agg?.losses ?? 0),
      draws: Number(agg?.draws ?? 0),
      byMode,
    };
  }

  async verifyGameOwnership(gameId: string, userId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: games.id })
      .from(games)
      .where(
        and(
          eq(games.id, gameId),
          or(eq(games.userId, userId), eq(games.opponentUserId, userId)),
        ),
      )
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

  private async markReviewStatus(gameId: string, status: 'pending' | 'completed'): Promise<void> {
    await this.db
      .update(games)
      .set({ reviewStatus: status })
      .where(eq(games.id, gameId));
  }
}
