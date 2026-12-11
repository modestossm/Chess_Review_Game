import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { loadConfig } from '../shared/config.js';
import { getDefaultMigrationsFolder, type ServerDb } from '../shared/db.js';
import { ConsoleEmailSender } from '../shared/email/index.js';
import { createTestContext, type TestContext } from './testDb.js';

interface WsQueue {
  next: (predicate?: (msg: Record<string, unknown>) => boolean, timeoutMs?: number) => Promise<Record<string, unknown>>;
  send: (payload: unknown) => void;
  close: () => void;
}

async function openWsClient(url: string): Promise<WsQueue> {
  const messages: Record<string, unknown>[] = [];
  const waiters: Array<{
    predicate: (msg: Record<string, unknown>) => boolean;
    resolve: (msg: Record<string, unknown>) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  const ws = new WebSocket(url);

  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('WebSocket open timeout')), 5000);
    ws.addEventListener('open', () => {
      clearTimeout(t);
      resolve();
    });
    ws.addEventListener('error', () => {
      clearTimeout(t);
      reject(new Error('WebSocket connection error'));
    });
  });

  ws.addEventListener('message', (event) => {
    const parsed = JSON.parse(String(event.data)) as Record<string, unknown>;
    const idx = waiters.findIndex((w) => w.predicate(parsed));
    if (idx !== -1) {
      const [w] = waiters.splice(idx, 1);
      if (w) {
        clearTimeout(w.timer);
        w.resolve(parsed);
      }
      return;
    }
    messages.push(parsed);
  });

  return {
    next(predicate = () => true, timeoutMs = 5000) {
      const existingIdx = messages.findIndex(predicate);
      if (existingIdx !== -1) {
        return Promise.resolve(messages.splice(existingIdx, 1)[0]!);
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const i = waiters.findIndex((w) => w.resolve === resolve);
          if (i !== -1) waiters.splice(i, 1);
          reject(new Error(`Timed out waiting for WS message. Buffered: ${JSON.stringify(messages)}`));
        }, timeoutMs);
        waiters.push({ predicate, resolve, reject, timer });
      });
    },
    send(payload: unknown) {
      ws.send(JSON.stringify(payload));
    },
    close() {
      ws.close();
    },
  };
}

const sampleReviewPayload = {
  depth: 8,
  multiPv: 2,
  analyzedAt: '2026-12-10T02:00:00.000Z',
  accuracyWhite: 94.2,
  accuracyBlack: 81.5,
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

describe('Realtime Multiplayer, Clocks, Reconnect & Ranking Integration', () => {
  let ctx: TestContext;
  let baseUrl: string;
  let wsBaseUrl: string;

  beforeAll(async () => {
    ctx = await createTestContext({
      realtimeTimings: {
        firstMoveAbortMs: 250,
        disconnectGraceMs: 300,
      },
    });
    const address = await ctx.app.listen({ host: '127.0.0.1', port: 0 });
    baseUrl = address;
    wsBaseUrl = address.replace(/^http/, 'ws');
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('plays a private room with two guests, rejects illegal moves, finishes checkmate, and supports quick rematch', async () => {
    const g1Res = await fetch(`${baseUrl}/api/realtime/guest-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'GuestOne' }),
    });
    expect(g1Res.status).toBe(201);
    const g1 = (await g1Res.json()) as { token: string };

    const g2Res = await fetch(`${baseUrl}/api/realtime/guest-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'GuestTwo' }),
    });
    expect(g2Res.status).toBe(201);
    const g2 = (await g2Res.json()) as { token: string };

    const roomRes = await fetch(`${baseUrl}/api/realtime/rooms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-guest-token': g1.token,
      },
      body: JSON.stringify({ timeControlKey: 'unlimited' }),
    });
    expect(roomRes.status).toBe(201);
    const { match } = (await roomRes.json()) as { match: { roomCode: string } };

    const ws1 = await openWsClient(`${wsBaseUrl}/ws?token=${encodeURIComponent(g1.token)}`);
    const ws2 = await openWsClient(`${wsBaseUrl}/ws?token=${encodeURIComponent(g2.token)}`);

    await ws1.next((m) => m.type === 'connected');
    await ws2.next((m) => m.type === 'connected');

    ws1.send({ type: 'room:join', roomCode: match.roomCode });
    await ws1.next((m) => m.type === 'match:state');

    const joinRes = await fetch(`${baseUrl}/api/realtime/rooms/${match.roomCode}/join`, {
      method: 'POST',
      headers: { 'x-guest-token': g2.token },
    });
    expect(joinRes.status).toBe(200);
    ws2.send({ type: 'room:join', roomCode: match.roomCode });
    await ws2.next(
      (m) =>
        m.type === 'match:state' &&
        (m.match as { status: string; black: unknown }).status === 'in_progress' &&
        Boolean((m.match as { black: unknown }).black),
    );

    // Reject illegal move manually sent by White (e2 -> e5)
    ws1.send({ type: 'move', roomCode: match.roomCode, from: 'e2', to: 'e5' });
    const errMsg = await ws1.next((m) => m.type === 'error');
    expect(errMsg.code).toBe('INVALID_MOVE');

    // Scholar's Mate: 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#
    const sequence: Array<[WsQueue, string, string]> = [
      [ws1, 'e2', 'e4'],
      [ws2, 'e7', 'e5'],
      [ws1, 'f1', 'c4'],
      [ws2, 'b8', 'c6'],
      [ws1, 'd1', 'h5'],
      [ws2, 'g8', 'f6'],
      [ws1, 'h5', 'f7'],
    ];

    for (const [sock, from, to] of sequence) {
      sock.send({ type: 'move', roomCode: match.roomCode, from, to });
      await sock.next(
        (m) =>
          m.type === 'match:state' &&
          ((m.match as { moves: Array<{ from: string; to: string }> }).moves.at(-1)?.to === to),
      );
    }

    const finalMsg = await ws2.next(
      (m) => m.type === 'match:state' && (m.match as { status: string }).status === 'finished',
    );
    const finalMatch = finalMsg.match as { result: string; terminationReason: string };
    expect(finalMatch.result).toBe('1-0');
    expect(finalMatch.terminationReason).toBe('checkmate');

    // Quick rematch with swapped colors
    ws1.send({ type: 'rematch:offer', roomCode: match.roomCode });
    await ws2.next(
      (m) =>
        m.type === 'match:state' && (m.match as { rematchOfferFrom: string }).rematchOfferFrom === 'w',
    );

    ws2.send({ type: 'rematch:accept', roomCode: match.roomCode });
    const rematchMsg = await ws1.next((m) => m.type === 'rematch:created');
    const rematchMatch = rematchMsg.match as {
      roomCode: string;
      white: { name: string };
      black: { name: string };
    };
    expect(rematchMatch.white.name).toBe('GuestTwo');
    expect(rematchMatch.black.name).toBe('GuestOne');

    ws1.close();
    ws2.close();
  });

  it('requires login for ranked queue, matches two users, updates Elo, and shares cached review', async () => {
    const guestRes = await fetch(`${baseUrl}/api/realtime/guest-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const guest = (await guestRes.json()) as { token: string };
    const guestWs = await openWsClient(`${wsBaseUrl}/ws?token=${encodeURIComponent(guest.token)}`);
    await guestWs.next((m) => m.type === 'connected');
    guestWs.send({ type: 'queue:join', timeControlKey: '3+2' });
    const guestErr = await guestWs.next((m) => m.type === 'error');
    expect(guestErr.code).toBe('AUTH_REQUIRED_FOR_RANKED');
    guestWs.close();

    const regA = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'ranked-a@example.com', password: 'Password123!', displayName: 'RankedA' },
    });
    const regB = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'ranked-b@example.com', password: 'Password123!', displayName: 'RankedB' },
    });
    const userA = regA.json() as { accessToken: string; user: { id: string } };
    const userB = regB.json() as { accessToken: string; user: { id: string } };

    const wsA = await openWsClient(`${wsBaseUrl}/ws?token=${encodeURIComponent(userA.accessToken)}`);
    const wsB = await openWsClient(`${wsBaseUrl}/ws?token=${encodeURIComponent(userB.accessToken)}`);
    await wsA.next((m) => m.type === 'connected');
    await wsB.next((m) => m.type === 'connected');

    wsA.send({ type: 'queue:join', timeControlKey: '3+2' });
    await wsA.next((m) => m.type === 'queue:waiting');

    wsB.send({ type: 'queue:join', timeControlKey: '3+2' });
    const matchedA = await wsA.next((m) => m.type === 'queue:matched');
    await wsB.next((m) => m.type === 'queue:matched');

    const matched = matchedA.match as {
      roomCode: string;
      white: { key: string };
      black: { key: string };
    };
    const aIsWhite = matched.white.key === `user:${userA.user.id}`;
    const whiteWs = aIsWhite ? wsA : wsB;
    const blackWs = aIsWhite ? wsB : wsA;

    whiteWs.send({ type: 'move', roomCode: matched.roomCode, from: 'e2', to: 'e4' });
    await blackWs.next(
      (m) => m.type === 'match:state' && (m.match as { moves: unknown[] }).moves.length === 1,
    );
    blackWs.send({ type: 'move', roomCode: matched.roomCode, from: 'e7', to: 'e5' });
    await whiteWs.next(
      (m) => m.type === 'match:state' && (m.match as { moves: unknown[] }).moves.length === 2,
    );

    blackWs.send({ type: 'resign', roomCode: matched.roomCode });
    const endedMsg = await whiteWs.next(
      (m) => m.type === 'match:state' && (m.match as { status: string }).status === 'finished',
    );
    const ended = endedMsg.match as {
      result: string;
      savedGameId: string | null;
      ratingChanges: {
        white: { after: number; delta: number };
        black: { after: number; delta: number };
      } | null;
    };

    expect(ended.result).toBe('1-0');
    expect(ended.savedGameId).toBeTruthy();
    expect(ended.ratingChanges?.white.delta).toBe(16);
    expect(ended.ratingChanges?.black.delta).toBe(-16);

    // Check /api/ranking/me for both players
    const rankRes = await ctx.app.inject({
      method: 'GET',
      url: '/api/ranking/me',
      headers: { authorization: `Bearer ${aIsWhite ? userA.accessToken : userB.accessToken}` },
    });
    expect(rankRes.statusCode).toBe(200);
    const rankData = rankRes.json() as {
      ratings: { blitz: { elo: number; wins: number } };
      history: Array<{ delta: number }>;
    };
    expect(rankData.ratings.blitz.elo).toBe(1216);
    expect(rankData.ratings.blitz.wins).toBe(1);
    expect(rankData.history[0]?.delta).toBe(16);

    // Leaderboard reflects updated Elo without leaking user emails
    const lbRes = await ctx.app.inject({
      method: 'GET',
      url: '/api/ranking/leaderboard?category=blitz&limit=10',
    });
    expect(lbRes.statusCode).toBe(200);
    expect(lbRes.body).not.toContain('@example.com');
    const lbBody = lbRes.json() as { entries: Array<{ displayName: string; elo: number }> };
    expect(lbBody.entries[0]?.elo).toBe(1216);

    // Post-match cached review flow: Player A saves review, Player B reads cached review
    const saveRev = await ctx.app.inject({
      method: 'PUT',
      url: `/api/games/${ended.savedGameId}/review`,
      headers: { authorization: `Bearer ${userA.accessToken}` },
      payload: sampleReviewPayload,
    });
    expect(saveRev.statusCode).toBe(200);

    const getRevB = await ctx.app.inject({
      method: 'GET',
      url: `/api/games/${ended.savedGameId}/review`,
      headers: { authorization: `Bearer ${userB.accessToken}` },
    });
    expect(getRevB.statusCode).toBe(200);
    expect((getRevB.json() as { review: { accuracyWhite: number } }).review.accuracyWhite).toBe(
      94.2,
    );

    wsA.close();
    wsB.close();
  });

  it('auto-aborts match without affecting Elo when no 1st move is played in time', async () => {
    const regA = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'abort-a@example.com', password: 'Password123!', displayName: 'AbortA' },
    });
    const regB = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'abort-b@example.com', password: 'Password123!', displayName: 'AbortB' },
    });
    const userA = regA.json() as { accessToken: string };
    const userB = regB.json() as { accessToken: string };

    const wsA = await openWsClient(`${wsBaseUrl}/ws?token=${encodeURIComponent(userA.accessToken)}`);
    const wsB = await openWsClient(`${wsBaseUrl}/ws?token=${encodeURIComponent(userB.accessToken)}`);
    await wsA.next((m) => m.type === 'connected');
    await wsB.next((m) => m.type === 'connected');

    wsA.send({ type: 'queue:join', timeControlKey: '5+0' });
    await wsA.next((m) => m.type === 'queue:waiting');
    wsB.send({ type: 'queue:join', timeControlKey: '5+0' });
    await wsA.next((m) => m.type === 'queue:matched');

    const abortedMsg = await wsA.next(
      (m) => m.type === 'match:state' && (m.match as { status: string }).status === 'aborted',
      3000,
    );
    expect((abortedMsg.match as { result: string }).result).toBe('*');

    const rankRes = await ctx.app.inject({
      method: 'GET',
      url: '/api/ranking/me',
      headers: { authorization: `Bearer ${userA.accessToken}` },
    });
    expect((rankRes.json() as { ratings: { blitz: { elo: number; gamesPlayed: number } } }).ratings.blitz).toMatchObject({
      elo: 1200,
      gamesPlayed: 0,
    });

    wsA.close();
    wsB.close();
  });

  it('handles disconnect/reconnect within grace period and marks abandoned after grace expiry', async () => {
    const g1 = (await (
      await fetch(`${baseUrl}/api/realtime/guest-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'ReconWhite' }),
      })
    ).json()) as { token: string };
    const g2 = (await (
      await fetch(`${baseUrl}/api/realtime/guest-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'ReconBlack' }),
      })
    ).json()) as { token: string };

    const { match } = (await (
      await fetch(`${baseUrl}/api/realtime/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-guest-token': g1.token },
        body: JSON.stringify({ timeControlKey: '5+0' }),
      })
    ).json()) as { match: { roomCode: string } };

    await fetch(`${baseUrl}/api/realtime/rooms/${match.roomCode}/join`, {
      method: 'POST',
      headers: { 'x-guest-token': g2.token },
    });

    const ws1 = await openWsClient(`${wsBaseUrl}/ws?token=${encodeURIComponent(g1.token)}`);
    let ws2 = await openWsClient(`${wsBaseUrl}/ws?token=${encodeURIComponent(g2.token)}`);
    await ws1.next((m) => m.type === 'connected');
    await ws2.next((m) => m.type === 'connected');

    ws1.send({ type: 'room:join', roomCode: match.roomCode });
    ws2.send({ type: 'room:join', roomCode: match.roomCode });
    await ws1.next((m) => m.type === 'match:state');
    await ws2.next((m) => m.type === 'match:state');

    // Play 1. e4 e5 to clear first-move abort timer
    ws1.send({ type: 'move', roomCode: match.roomCode, from: 'e2', to: 'e4' });
    await ws2.next((m) => m.type === 'match:state' && (m.match as { moves: unknown[] }).moves.length === 1);
    ws2.send({ type: 'move', roomCode: match.roomCode, from: 'e7', to: 'e5' });
    await ws1.next((m) => m.type === 'match:state' && (m.match as { moves: unknown[] }).moves.length === 2);

    // Disconnect Black and immediately reconnect within grace period (300ms)
    ws2.close();
    await ws1.next((m) => m.type === 'player:disconnected');

    ws2 = await openWsClient(`${wsBaseUrl}/ws?token=${encodeURIComponent(g2.token)}`);
    await ws2.next((m) => m.type === 'connected');
    ws2.send({ type: 'room:join', roomCode: match.roomCode });
    await ws1.next((m) => m.type === 'player:reconnected');

    const resumedState = await ws2.next((m) => m.type === 'match:state');
    expect((resumedState.match as { status: string; moves: unknown[] }).status).toBe('in_progress');
    expect((resumedState.match as { moves: unknown[] }).moves.length).toBe(2);

    // Now disconnect Black and let grace timer expire -> abandoned, White wins 1-0
    ws2.close();
    const abandonedMsg = await ws1.next(
      (m) => m.type === 'match:state' && (m.match as { status: string }).status === 'abandoned',
      3000,
    );
    expect((abandonedMsg.match as { result: string; terminationReason: string }).result).toBe('1-0');
    expect(
      (abandonedMsg.match as { result: string; terminationReason: string }).terminationReason,
    ).toBe('abandoned');

    ws1.close();
  });

  it('ends match by timeout when server clock expires', async () => {
    const clockCtx = await createTestContext({
      realtimeTimings: {
        firstMoveAbortMs: 2000,
        disconnectGraceMs: 2000,
        initialTimeOverrideMs: 120,
      },
    });
    const addr = await clockCtx.app.listen({ host: '127.0.0.1', port: 0 });
    const wsAddr = addr.replace(/^http/, 'ws');

    try {
      const g1 = (await (
        await fetch(`${addr}/api/realtime/guest-token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ displayName: 'ClockW' }),
        })
      ).json()) as { token: string };
      const g2 = (await (
        await fetch(`${addr}/api/realtime/guest-token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ displayName: 'ClockB' }),
        })
      ).json()) as { token: string };

      const { match } = (await (
        await fetch(`${addr}/api/realtime/rooms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-guest-token': g1.token },
          body: JSON.stringify({ timeControlKey: '1+0' }),
        })
      ).json()) as { match: { roomCode: string } };

      await fetch(`${addr}/api/realtime/rooms/${match.roomCode}/join`, {
        method: 'POST',
        headers: { 'x-guest-token': g2.token },
      });

      const ws1 = await openWsClient(`${wsAddr}/ws?token=${encodeURIComponent(g1.token)}`);
      const ws2 = await openWsClient(`${wsAddr}/ws?token=${encodeURIComponent(g2.token)}`);
      await ws1.next((m) => m.type === 'connected');
      await ws2.next((m) => m.type === 'connected');
      ws1.send({ type: 'room:join', roomCode: match.roomCode });
      ws2.send({ type: 'room:join', roomCode: match.roomCode });
      await ws1.next((m) => m.type === 'match:state');
      await ws2.next((m) => m.type === 'match:state');

      // White plays 1. e4 -> starts Black's 120ms clock; Black does not move and times out
      ws1.send({ type: 'move', roomCode: match.roomCode, from: 'e2', to: 'e4' });
      const timeoutMsg = await ws1.next(
        (m) => m.type === 'match:state' && (m.match as { status: string }).status === 'finished',
        3000,
      );
      expect((timeoutMsg.match as { result: string; terminationReason: string }).result).toBe('1-0');
      expect(
        (timeoutMsg.match as { result: string; terminationReason: string }).terminationReason,
      ).toBe('timeout');

      ws1.close();
      ws2.close();
    } finally {
      await clockCtx.close();
    }
  });

  it('rehydrates an active match from Postgres after server restart', async () => {
    const pglite = new PGlite();
    const db = drizzlePglite(pglite);
    await migratePglite(db, { migrationsFolder: getDefaultMigrationsFolder() });
    const compatibleDb = db as unknown as ServerDb;
    const config = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: 'test-rehydration-secret-at-least-32-chars',
      APP_ORIGIN: 'http://localhost:5173',
      COOKIE_SECURE: 'false',
    });
    const emailSender = new ConsoleEmailSender({ logToConsole: false });
    const pingDb = async () => {
      await compatibleDb.execute(sql`SELECT 1`);
      return true;
    };

    const app1 = await buildApp({
      config,
      db: compatibleDb,
      pingDb,
      emailSender,
      disableRateLimit: true,
      disableLogging: true,
    });
    const addr1 = await app1.listen({ host: '127.0.0.1', port: 0 });
    const wsAddr1 = addr1.replace(/^http/, 'ws');

    const g1 = (await (
      await fetch(`${addr1}/api/realtime/guest-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'RestartW' }),
      })
    ).json()) as { token: string };
    const g2 = (await (
      await fetch(`${addr1}/api/realtime/guest-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'RestartB' }),
      })
    ).json()) as { token: string };

    const { match } = (await (
      await fetch(`${addr1}/api/realtime/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-guest-token': g1.token },
        body: JSON.stringify({ timeControlKey: '5+0' }),
      })
    ).json()) as { match: { roomCode: string } };

    await fetch(`${addr1}/api/realtime/rooms/${match.roomCode}/join`, {
      method: 'POST',
      headers: { 'x-guest-token': g2.token },
    });

    const ws1a = await openWsClient(`${wsAddr1}/ws?token=${encodeURIComponent(g1.token)}`);
    const ws2a = await openWsClient(`${wsAddr1}/ws?token=${encodeURIComponent(g2.token)}`);
    await ws1a.next((m) => m.type === 'connected');
    await ws2a.next((m) => m.type === 'connected');
    ws1a.send({ type: 'room:join', roomCode: match.roomCode });
    ws2a.send({ type: 'room:join', roomCode: match.roomCode });
    await ws1a.next((m) => m.type === 'match:state');
    await ws2a.next((m) => m.type === 'match:state');

    ws1a.send({ type: 'move', roomCode: match.roomCode, from: 'e2', to: 'e4' });
    await ws2a.next((m) => m.type === 'match:state' && (m.match as { moves: unknown[] }).moves.length === 1);
    ws2a.send({ type: 'move', roomCode: match.roomCode, from: 'e7', to: 'e5' });
    await ws1a.next((m) => m.type === 'match:state' && (m.match as { moves: unknown[] }).moves.length === 2);

    ws1a.close();
    ws2a.close();
    await app1.close();

    // Start fresh Fastify server instance against same DB (empty in-memory rooms map)
    const app2 = await buildApp({
      config,
      db: compatibleDb,
      pingDb,
      emailSender,
      disableRateLimit: true,
      disableLogging: true,
    });
    const addr2 = await app2.listen({ host: '127.0.0.1', port: 0 });
    const wsAddr2 = addr2.replace(/^http/, 'ws');

    try {
      const ws1b = await openWsClient(`${wsAddr2}/ws?token=${encodeURIComponent(g1.token)}`);
      const ws2b = await openWsClient(`${wsAddr2}/ws?token=${encodeURIComponent(g2.token)}`);
      await ws1b.next((m) => m.type === 'connected');
      await ws2b.next((m) => m.type === 'connected');

      ws1b.send({ type: 'room:join', roomCode: match.roomCode });
      const rehydrated = await ws1b.next((m) => m.type === 'match:state');
      expect((rehydrated.match as { moves: unknown[]; status: string }).status).toBe('in_progress');
      expect((rehydrated.match as { moves: unknown[] }).moves.length).toBe(2);

      ws2b.send({ type: 'room:join', roomCode: match.roomCode });
      await ws2b.next((m) => m.type === 'match:state');

      // Continue playing from rehydrated state
      ws1b.send({ type: 'move', roomCode: match.roomCode, from: 'f1', to: 'c4' });
      const nextState = await ws2b.next(
        (m) => m.type === 'match:state' && (m.match as { moves: unknown[] }).moves.length === 3,
      );
      expect((nextState.match as { moves: Array<{ san: string }> }).moves[2]?.san).toBe('Bc4');

      ws1b.close();
      ws2b.close();
    } finally {
      await app2.close();
      await pglite.close();
    }
  });
});
