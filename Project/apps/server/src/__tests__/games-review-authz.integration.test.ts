import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { games } from '../modules/games/schema.js';
import { createTestContext, type TestContext } from './testDb.js';

const sampleReviewPayload = {
  depth: 8,
  multiPv: 2,
  analyzedAt: '2026-12-09T20:00:00.000Z',
  accuracyWhite: 91.5,
  accuracyBlack: 78.2,
  opening: { eco: 'C20', name: "King's Pawn Game", movesCount: 2, uciMoves: ['e2e4', 'e7e5'] },
  moves: [
    {
      ply: 1,
      moveNumber: 1,
      color: 'w',
      san: 'e4',
      uci: 'e2e4',
      fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      bestMoveUci: 'e2e4',
      bestMoveSan: 'e4',
      evalBefore: { type: 'cp', value: 20 },
      evalAfter: { type: 'cp', value: 25 },
      winBefore: 51.8,
      winAfter: 52.3,
      winLoss: 0,
      accuracy: 100,
      category: 'book',
      phase: 'opening',
    },
  ],
  evalGraph: [{ ply: 0, label: '0', evalCp: 20, whiteWinPercent: 51.8, score: { type: 'cp', value: 20 } }],
  worstMovesAll: [],
  worstMovesWhite: [],
  worstMovesBlack: [],
};

async function registerUser(ctx: TestContext, email: string, displayName: string) {
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: {
      email,
      password: 'Password1234!',
      displayName,
    },
  });
  expect(res.statusCode).toBe(201);
  return res.json() as { accessToken: string; user: { id: string; email: string } };
}

describe('Games, Cached Reviews, Sharing & Cross-User Authorization', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('creates, batch-imports idempotently, caches review, shares publicly, and enforces strict ownership', async () => {
    const userA = await registerUser(ctx, 'usera@example.com', 'User A');
    const userB = await registerUser(ctx, 'userb@example.com', 'User B');

    // User A creates a game
    const createRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/games',
      headers: { authorization: `Bearer ${userA.accessToken}` },
      payload: {
        clientId: 'local-game-1',
        white: 'User A',
        black: 'Bot 800',
        result: '1-0',
        pgn: '1. e4 e5 1-0',
        startingFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        finalFen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        mode: 'bot',
        source: 'local',
        humanColor: 'w',
        botElo: 800,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const { game } = createRes.json() as { game: { id: string; reviewStatus: string } };
    expect(game.reviewStatus).toBe('pending');

    // Batch import with duplicate clientId + 1 new game
    const batchRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/games/import-batch',
      headers: { authorization: `Bearer ${userA.accessToken}` },
      payload: {
        games: [
          {
            clientId: 'local-game-1',
            white: 'User A',
            black: 'Bot 800',
            result: '1-0',
            pgn: '1. e4 e5 1-0',
            startingFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            finalFen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
            mode: 'bot',
          },
          {
            clientId: 'local-game-2',
            white: 'Bot 1200',
            black: 'User A',
            result: '1-0',
            pgn: '1. d4 d5 1-0',
            startingFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            finalFen: 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2',
            mode: 'bot',
            humanColor: 'b',
            botElo: 1200,
          },
        ],
      },
    });
    expect(batchRes.statusCode).toBe(200);
    const batchBody = batchRes.json() as { imported: number; skipped: number };
    expect(batchBody.imported).toBe(1);
    expect(batchBody.skipped).toBe(1);

    // User B cannot access or delete User A's game
    const bGetGame = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${game.id}`,
      headers: { authorization: `Bearer ${userB.accessToken}` },
    });
    expect(bGetGame.statusCode).toBe(404);

    const bDeleteGame = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/games/${game.id}`,
      headers: { authorization: `Bearer ${userB.accessToken}` },
    });
    expect(bDeleteGame.statusCode).toBe(404);

    const bSaveReview = await ctx.app.inject({
      method: 'PUT',
      url: `/api/games/${game.id}/review`,
      headers: { authorization: `Bearer ${userB.accessToken}` },
      payload: sampleReviewPayload,
    });
    expect(bSaveReview.statusCode).toBe(404);

    // User A saves cached review
    const saveReviewRes = await ctx.app.inject({
      method: 'PUT',
      url: `/api/games/${game.id}/review`,
      headers: { authorization: `Bearer ${userA.accessToken}` },
      payload: sampleReviewPayload,
    });
    expect(saveReviewRes.statusCode).toBe(200);
    const savedReview = saveReviewRes.json() as {
      review: { gameId: string; accuracyWhite: number; isPublic: boolean };
    };
    expect(savedReview.review.accuracyWhite).toBe(91.5);
    expect(savedReview.review.isPublic).toBe(false);

    // EventBus review.saved updated game reviewStatus -> completed
    const aGetGame = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${game.id}`,
      headers: { authorization: `Bearer ${userA.accessToken}` },
    });
    expect(aGetGame.statusCode).toBe(200);
    expect((aGetGame.json() as { game: { reviewStatus: string } }).game.reviewStatus).toBe(
      'completed',
    );

    // User B cannot read User A's private cached review
    const bGetReview = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${game.id}/review`,
      headers: { authorization: `Bearer ${userB.accessToken}` },
    });
    expect(bGetReview.statusCode).toBe(404);

    // User A reads cached review (opening metadata preserved)
    const aGetReview = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${game.id}/review`,
      headers: { authorization: `Bearer ${userA.accessToken}` },
    });
    expect(aGetReview.statusCode).toBe(200);
    const aGetReviewBody = aGetReview.json() as {
      review: {
        data: { depth: number; opening?: { movesCount?: number; uciMoves?: string[] } };
      };
    };
    expect(aGetReviewBody.review.data.depth).toBe(8);
    expect(aGetReviewBody.review.data.opening?.movesCount).toBe(2);
    expect(aGetReviewBody.review.data.opening?.uciMoves).toEqual(['e2e4', 'e7e5']);

    // User A checks stats
    const statsRes = await ctx.app.inject({
      method: 'GET',
      url: '/api/stats',
      headers: { authorization: `Bearer ${userA.accessToken}` },
    });
    expect(statsRes.statusCode).toBe(200);
    const statsBody = statsRes.json() as {
      stats: { totalGames: number; reviewedGames: number; wins: number; losses: number };
    };
    expect(statsBody.stats.totalGames).toBe(2);
    expect(statsBody.stats.reviewedGames).toBe(1);
    expect(statsBody.stats.wins).toBe(1);
    expect(statsBody.stats.losses).toBe(1);

    // User B cannot enable share on User A's review
    const bShare = await ctx.app.inject({
      method: 'POST',
      url: `/api/games/${game.id}/review/share`,
      headers: { authorization: `Bearer ${userB.accessToken}` },
      payload: { isPublic: true },
    });
    expect(bShare.statusCode).toBe(404);

    // User A enables public share with aiReport (stored in dedicated column, not review.data)
    const sampleSharedAiReport = {
      headline: 'Abertura sólida',
      characterTags: ['posicional'],
      executiveSummary: 'Partida equilibrada desde a abertura.',
      whiteAssessment: {
        summary: 'Desenvolvimento consistente.',
        strength: 'Controle central',
        weakness: 'Tempo na ala da dama',
      },
      blackAssessment: {
        summary: 'Defesa ativa.',
        strength: 'Contra-jogo rápido',
        weakness: 'Estrutura de peões',
      },
      phases: [],
      decisiveMoments: [],
      moveNotes: [],
      references: {
        techniques: [],
        historicalGames: [],
      },
      studyPlan: [],
      meta: {
        model: 'gemini-2.5-flash',
        provider: 'gemini',
        tone: 'didactic',
        coverageMode: 'hybrid',
        locale: 'pt-BR',
        reviewDepth: 8,
        createdAt: '2026-12-19T12:00:00.000Z',
      },
    };
    const aShareOn = await ctx.app.inject({
      method: 'POST',
      url: `/api/games/${game.id}/review/share`,
      headers: { authorization: `Bearer ${userA.accessToken}` },
      payload: { isPublic: true, aiReport: sampleSharedAiReport },
    });
    expect(aShareOn.statusCode).toBe(200);
    const { shareId, isPublic } = aShareOn.json() as { shareId: string; isPublic: boolean };
    expect(isPublic).toBe(true);
    expect(shareId).toBeTruthy();

    // Re-saving the basic review preserves sharedAiReport without smuggling it into review.data
    const resaveRes = await ctx.app.inject({
      method: 'PUT',
      url: `/api/games/${game.id}/review`,
      headers: { authorization: `Bearer ${userA.accessToken}` },
      payload: sampleReviewPayload,
    });
    expect(resaveRes.statusCode).toBe(200);

    // Public unauthenticated access works, exposes sharedAiReport, and does not leak user email
    const publicRes = await ctx.app.inject({
      method: 'GET',
      url: `/api/reviews/shared/${shareId}`,
    });
    expect(publicRes.statusCode).toBe(200);
    const publicText = publicRes.body;
    expect(publicText).not.toContain('usera@example.com');
    const publicJson = publicRes.json() as {
      review: {
        sharedAiReport?: { headline?: string } | null;
        data: Record<string, unknown>;
      };
    };
    expect(publicJson.review.sharedAiReport?.headline).toBe('Abertura sólida');
    expect('sharedAiReport' in publicJson.review.data).toBe(false);

    // User A disables share -> public link returns 404
    const aShareOff = await ctx.app.inject({
      method: 'POST',
      url: `/api/games/${game.id}/review/share`,
      headers: { authorization: `Bearer ${userA.accessToken}` },
      payload: { isPublic: false },
    });
    expect(aShareOff.statusCode).toBe(200);

    const publicAfterOff = await ctx.app.inject({
      method: 'GET',
      url: `/api/reviews/shared/${shareId}`,
    });
    expect(publicAfterOff.statusCode).toBe(404);

    // Deleting game triggers game.deleted -> review removed
    const aDelete = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/games/${game.id}`,
      headers: { authorization: `Bearer ${userA.accessToken}` },
    });
    expect(aDelete.statusCode).toBe(204);

    const aGetAfterDelete = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${game.id}`,
      headers: { authorization: `Bearer ${userA.accessToken}` },
    });
    expect(aGetAfterDelete.statusCode).toBe(404);
  });

  it('toggles favorites per user, filters favoritesOnly, enforces authz, and isolates shared online games', async () => {
    const playerA = await registerUser(ctx, 'fav-a@example.com', 'Fav A');
    const playerB = await registerUser(ctx, 'fav-b@example.com', 'Fav B');
    const outsider = await registerUser(ctx, 'fav-c@example.com', 'Outsider');

    // Create a game already favorited offline
    const createdFavRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/games',
      headers: { authorization: `Bearer ${playerA.accessToken}` },
      payload: {
        clientId: 'fav-local-1',
        white: 'Fav A',
        black: 'Bot 600',
        result: '1-0',
        pgn: '1. e4 e5 1-0',
        startingFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        finalFen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        mode: 'bot',
        isFavorite: true,
      },
    });
    expect(createdFavRes.statusCode).toBe(201);
    const createdFav = (createdFavRes.json() as { game: { id: string; isFavorite: boolean } }).game;
    expect(createdFav.isFavorite).toBe(true);

    // Create a second non-favorite game
    const createdNormalRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/games',
      headers: { authorization: `Bearer ${playerA.accessToken}` },
      payload: {
        clientId: 'fav-local-2',
        white: 'Fav A',
        black: 'Bot 800',
        result: '0-1',
        pgn: '1. d4 d5 0-1',
        startingFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        finalFen: 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2',
        mode: 'bot',
      },
    });
    expect(createdNormalRes.statusCode).toBe(201);
    const createdNormal = (
      createdNormalRes.json() as { game: { id: string; isFavorite: boolean } }
    ).game;
    expect(createdNormal.isFavorite).toBe(false);

    // Filter favoritesOnly=true returns only the favorited game
    const favOnlyRes = await ctx.app.inject({
      method: 'GET',
      url: '/api/games?favoritesOnly=true',
      headers: { authorization: `Bearer ${playerA.accessToken}` },
    });
    expect(favOnlyRes.statusCode).toBe(200);
    const favOnlyBody = favOnlyRes.json() as {
      games: Array<{ id: string; isFavorite: boolean }>;
      total: number;
    };
    expect(favOnlyBody.total).toBe(1);
    expect(favOnlyBody.games.map((g) => g.id)).toEqual([createdFav.id]);
    expect(favOnlyBody.games[0]?.isFavorite).toBe(true);

    // favoritesOnly=false returns all games (guards against Boolean("false") === true bug)
    const favFalseRes = await ctx.app.inject({
      method: 'GET',
      url: '/api/games?favoritesOnly=false',
      headers: { authorization: `Bearer ${playerA.accessToken}` },
    });
    expect(favFalseRes.statusCode).toBe(200);
    expect((favFalseRes.json() as { total: number }).total).toBe(2);

    // Outsider cannot favorite playerA's game
    const outsiderPatch = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/games/${createdNormal.id}/favorite`,
      headers: { authorization: `Bearer ${outsider.accessToken}` },
      payload: { isFavorite: true },
    });
    expect(outsiderPatch.statusCode).toBe(404);

    // Player A toggles favorite ON then OFF
    const patchOn = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/games/${createdNormal.id}/favorite`,
      headers: { authorization: `Bearer ${playerA.accessToken}` },
      payload: { isFavorite: true },
    });
    expect(patchOn.statusCode).toBe(200);
    expect(patchOn.json()).toEqual({ gameId: createdNormal.id, isFavorite: true });

    const getAfterOn = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${createdNormal.id}`,
      headers: { authorization: `Bearer ${playerA.accessToken}` },
    });
    expect((getAfterOn.json() as { game: { isFavorite: boolean } }).game.isFavorite).toBe(true);

    const patchOff = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/games/${createdNormal.id}/favorite`,
      headers: { authorization: `Bearer ${playerA.accessToken}` },
      payload: { isFavorite: false },
    });
    expect(patchOff.statusCode).toBe(200);
    expect(patchOff.json()).toEqual({ gameId: createdNormal.id, isFavorite: false });

    // Shared online game between playerA (white) and playerB (black)
    const [onlineRow] = await ctx.db
      .insert(games)
      .values({
        userId: playerA.user.id,
        opponentUserId: playerB.user.id,
        white: 'Fav A',
        black: 'Fav B',
        result: '1/2-1/2',
        pgn: '1. e4 e5 1/2-1/2',
        startingFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        finalFen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        mode: 'online',
        source: 'online',
        humanColor: 'w',
      })
      .returning();
    expect(onlineRow).toBeTruthy();

    // Player A favorites the online game -> Player B still sees isFavorite=false
    const aFavOnline = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/games/${onlineRow!.id}/favorite`,
      headers: { authorization: `Bearer ${playerA.accessToken}` },
      payload: { isFavorite: true },
    });
    expect(aFavOnline.statusCode).toBe(200);

    const bSeesOnline = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${onlineRow!.id}`,
      headers: { authorization: `Bearer ${playerB.accessToken}` },
    });
    expect(bSeesOnline.statusCode).toBe(200);
    expect((bSeesOnline.json() as { game: { isFavorite: boolean } }).game.isFavorite).toBe(false);

    // Player B favorites it, then Player A unfavorites it -> Player B retains isFavorite=true
    const bFavOnline = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/games/${onlineRow!.id}/favorite`,
      headers: { authorization: `Bearer ${playerB.accessToken}` },
      payload: { isFavorite: true },
    });
    expect(bFavOnline.statusCode).toBe(200);

    await ctx.app.inject({
      method: 'PATCH',
      url: `/api/games/${onlineRow!.id}/favorite`,
      headers: { authorization: `Bearer ${playerA.accessToken}` },
      payload: { isFavorite: false },
    });

    const aAfterUnfav = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${onlineRow!.id}`,
      headers: { authorization: `Bearer ${playerA.accessToken}` },
    });
    const bAfterAUnfav = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${onlineRow!.id}`,
      headers: { authorization: `Bearer ${playerB.accessToken}` },
    });
    expect((aAfterUnfav.json() as { game: { isFavorite: boolean } }).game.isFavorite).toBe(false);
    expect((bAfterAUnfav.json() as { game: { isFavorite: boolean } }).game.isFavorite).toBe(true);
  });
});
