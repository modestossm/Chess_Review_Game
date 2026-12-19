import type { TimeControlCategory } from '@chess/contracts';
import { and, desc, eq } from 'drizzle-orm';
import type { ServerDb } from '../../shared/db.js';
import { calculateEloUpdate, INITIAL_ELO, type RankedCategory } from './elo.js';
import { ratingHistory, ratings } from './schema.js';

export interface IdentityNamesGateway {
  getDisplayNamesByIds(userIds: string[]): Promise<Map<string, string>>;
}

export interface RatingSnapshot {
  category: RankedCategory;
  elo: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  updatedAt: string;
}

export interface RatingHistoryEntry {
  id: string;
  matchId: string;
  category: string;
  color: 'w' | 'b' | null;
  eloBefore: number;
  eloAfter: number;
  delta: number;
  createdAt: string;
}

export interface MatchRatingChange {
  white?: { before: number; after: number; delta: number };
  black?: { before: number; after: number; delta: number };
}

export interface RecordRankedMatchInput {
  matchId: string;
  kind: 'private' | 'ranked';
  category: TimeControlCategory;
  whiteUserId: string | null;
  blackUserId: string | null;
  result: '1-0' | '0-1' | '1/2-1/2';
}

export interface RankingPublicApi {
  getRatingForUser(userId: string, category: RankedCategory): Promise<number>;
  getMatchRatingChange(matchId: string): Promise<MatchRatingChange | null>;
  recordRankedMatch(input: RecordRankedMatchInput): Promise<MatchRatingChange | null>;
}

type DbLike = Pick<ServerDb, 'select' | 'insert' | 'update'>;

function toSnapshot(row: typeof ratings.$inferSelect): RatingSnapshot {
  return {
    category: row.category as RankedCategory,
    elo: row.elo,
    gamesPlayed: row.gamesPlayed,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class RankingService implements RankingPublicApi {
  constructor(
    private readonly db: ServerDb,
    private readonly identityGateway: IdentityNamesGateway,
  ) {}

  private async getOrCreateRatingRow(
    db: DbLike,
    userId: string,
    category: RankedCategory,
  ): Promise<typeof ratings.$inferSelect> {
    const [existing] = await db
      .select()
      .from(ratings)
      .where(and(eq(ratings.userId, userId), eq(ratings.category, category)))
      .limit(1);

    if (existing) {
      return existing;
    }

    const [inserted] = await db
      .insert(ratings)
      .values({
        userId,
        category,
        elo: INITIAL_ELO,
        gamesPlayed: 0,
        wins: 0,
        losses: 0,
        draws: 0,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted) {
      return inserted;
    }

    const [reloaded] = await db
      .select()
      .from(ratings)
      .where(and(eq(ratings.userId, userId), eq(ratings.category, category)))
      .limit(1);
    if (!reloaded) {
      throw new Error('Failed to load rating row');
    }
    return reloaded;
  }

  async getRatingForUser(userId: string, category: RankedCategory): Promise<number> {
    const row = await this.getOrCreateRatingRow(this.db, userId, category);
    return row.elo;
  }

  async getUserRatings(userId: string): Promise<{
    ratings: Record<RankedCategory, RatingSnapshot>;
    history: RatingHistoryEntry[];
  }> {
    const categories: RankedCategory[] = ['bullet', 'blitz', 'rapid'];
    const snapshots = await Promise.all(
      categories.map((cat) => this.getOrCreateRatingRow(this.db, userId, cat)),
    );

    const historyRows = await this.db
      .select()
      .from(ratingHistory)
      .where(eq(ratingHistory.userId, userId))
      .orderBy(desc(ratingHistory.createdAt))
      .limit(30);

    return {
      ratings: {
        bullet: toSnapshot(snapshots[0]!),
        blitz: toSnapshot(snapshots[1]!),
        rapid: toSnapshot(snapshots[2]!),
      },
      history: historyRows.map((h) => ({
        id: h.id,
        matchId: h.matchId,
        category: h.category,
        color: h.color === 'w' || h.color === 'b' ? h.color : null,
        eloBefore: h.eloBefore,
        eloAfter: h.eloAfter,
        delta: h.delta,
        createdAt: h.createdAt.toISOString(),
      })),
    };
  }

  async getLeaderboard(
    category: RankedCategory,
    limit: number,
  ): Promise<Array<RatingSnapshot & { userId: string; displayName: string }>> {
    const rows = await this.db
      .select()
      .from(ratings)
      .where(eq(ratings.category, category))
      .orderBy(desc(ratings.elo), desc(ratings.gamesPlayed))
      .limit(limit);

    const namesMap = await this.identityGateway.getDisplayNamesByIds(rows.map((r) => r.userId));

    return rows.map((row) => ({
      userId: row.userId,
      displayName: namesMap.get(row.userId) ?? 'Player',
      ...toSnapshot(row),
    }));
  }

  async getMatchRatingChange(matchId: string): Promise<MatchRatingChange | null> {
    const rows = await this.db
      .select()
      .from(ratingHistory)
      .where(eq(ratingHistory.matchId, matchId));

    if (rows.length === 0) {
      return null;
    }

    // Prefer explicit color column; fallback to insertion order for legacy pre-migration rows.
    const whiteRow = rows.find((r) => r.color === 'w') ?? (!rows.some((r) => r.color) ? rows[0] : undefined);
    const blackRow = rows.find((r) => r.color === 'b') ?? (!rows.some((r) => r.color) ? rows[1] : undefined);

    return {
      ...(whiteRow
        ? {
            white: {
              before: whiteRow.eloBefore,
              after: whiteRow.eloAfter,
              delta: whiteRow.delta,
            },
          }
        : {}),
      ...(blackRow
        ? {
            black: {
              before: blackRow.eloBefore,
              after: blackRow.eloAfter,
              delta: blackRow.delta,
            },
          }
        : {}),
    };
  }

  async recordRankedMatch(payload: RecordRankedMatchInput): Promise<MatchRatingChange | null> {
    if (
      payload.kind !== 'ranked' ||
      payload.category === 'casual' ||
      !payload.whiteUserId ||
      !payload.blackUserId ||
      payload.whiteUserId === payload.blackUserId
    ) {
      return null;
    }

    const whiteUserId = payload.whiteUserId;
    const blackUserId = payload.blackUserId;
    const category = payload.category as RankedCategory;

    return this.db.transaction(async (tx) => {
      const existingHistory = await tx
        .select({ id: ratingHistory.id })
        .from(ratingHistory)
        .where(eq(ratingHistory.matchId, payload.matchId))
        .limit(1);

      if (existingHistory.length > 0) {
        return this.getMatchRatingChange(payload.matchId);
      }

      const whiteRow = await this.getOrCreateRatingRow(tx, whiteUserId, category);
      const blackRow = await this.getOrCreateRatingRow(tx, blackUserId, category);

      const calc = calculateEloUpdate({
        whiteElo: whiteRow.elo,
        blackElo: blackRow.elo,
        whiteGamesPlayed: whiteRow.gamesPlayed,
        blackGamesPlayed: blackRow.gamesPlayed,
        result: payload.result,
      });

      const now = new Date();
      const whiteWin = payload.result === '1-0' ? 1 : 0;
      const blackWin = payload.result === '0-1' ? 1 : 0;
      const drawInc = payload.result === '1/2-1/2' ? 1 : 0;

      await tx
        .update(ratings)
        .set({
          elo: calc.whiteAfter,
          gamesPlayed: whiteRow.gamesPlayed + 1,
          wins: whiteRow.wins + whiteWin,
          losses: whiteRow.losses + blackWin,
          draws: whiteRow.draws + drawInc,
          updatedAt: now,
        })
        .where(eq(ratings.id, whiteRow.id));

      await tx
        .update(ratings)
        .set({
          elo: calc.blackAfter,
          gamesPlayed: blackRow.gamesPlayed + 1,
          wins: blackRow.wins + blackWin,
          losses: blackRow.losses + whiteWin,
          draws: blackRow.draws + drawInc,
          updatedAt: now,
        })
        .where(eq(ratings.id, blackRow.id));

      await tx.insert(ratingHistory).values([
        {
          userId: whiteUserId,
          matchId: payload.matchId,
          category,
          color: 'w',
          eloBefore: whiteRow.elo,
          eloAfter: calc.whiteAfter,
          delta: calc.whiteDelta,
        },
        {
          userId: blackUserId,
          matchId: payload.matchId,
          category,
          color: 'b',
          eloBefore: blackRow.elo,
          eloAfter: calc.blackAfter,
          delta: calc.blackDelta,
        },
      ]);

      return {
        white: {
          before: whiteRow.elo,
          after: calc.whiteAfter,
          delta: calc.whiteDelta,
        },
        black: {
          before: blackRow.elo,
          after: calc.blackAfter,
          delta: calc.blackDelta,
        },
      };
    });
  }
}
