import crypto from 'node:crypto';
import {
  INITIAL_FEN,
  getPositionRepetitionKey,
  type Color,
  type MoveRecord,
} from '@chess/chess-core';
import type {
  MatchRatingChangeDto,
  MatchStateSnapshotDto,
  MatchStatus,
  TimeControlCategory,
  TimeControlKey,
  TimeControlSpec,
} from '@chess/contracts';
import { eq } from 'drizzle-orm';
import type { ServerDb } from '../../shared/db.js';
import { ConflictError, NotFoundError } from '../../shared/errors.js';
import { participantKey, type ParticipantIdentity } from './guestAuth.js';
import { matches } from './schema.js';
import { getTimeControl } from './timeControls.js';

export type { MatchStatus };
export type MatchRatingChangeView = MatchRatingChangeDto;
export type MatchStateSnapshot = MatchStateSnapshotDto;

export interface RealtimeSocketLike {
  readonly readyState: number;
  send(data: string): void;
}

export interface RealtimeTimingConfig {
  firstMoveAbortMs: number;
  disconnectGraceMs: number;
  maxActiveRooms: number;
  maxWaitingRoomsPerPlayer: number;
  initialTimeOverrideMs?: number;
}

export const DEFAULT_REALTIME_TIMINGS: RealtimeTimingConfig = {
  firstMoveAbortMs: 45_000,
  disconnectGraceMs: 120_000,
  maxActiveRooms: 500,
  maxWaitingRoomsPerPlayer: 3,
};

export interface GamesRealtimeGateway {
  createOnlineGame(input: {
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
  }): Promise<{ id: string } | null>;
}

export interface RankingRealtimeGateway {
  getRatingForUser(userId: string, category: 'bullet' | 'blitz' | 'rapid'): Promise<number>;
  getMatchRatingChange(matchId: string): Promise<MatchRatingChangeView | null>;
  recordRankedMatch(input: {
    matchId: string;
    kind: 'private' | 'ranked';
    category: TimeControlCategory;
    whiteUserId: string | null;
    blackUserId: string | null;
    result: '1-0' | '0-1' | '1/2-1/2';
  }): Promise<MatchRatingChangeView | null>;
}

export interface SeatInfo {
  participant: ParticipantIdentity;
  key: string;
  elo?: number;
}

export interface ActiveRoom {
  id: string;
  roomCode: string;
  kind: 'private' | 'ranked';
  timeControl: TimeControlSpec;
  status: MatchStatus;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  terminationReason: string | null;
  white: SeatInfo;
  black: SeatInfo | null;
  startingFen: string;
  currentFen: string;
  moves: MoveRecord[];
  pgn: string;
  positionCounts: Map<string, number>;
  turn: Color;
  whiteTimeMs: number | null;
  blackTimeMs: number | null;
  lastClockTickAt: number | null;
  startedAt: Date | null;
  endedAt: Date | null;
  drawOfferFrom: Color | null;
  rematchOfferFrom: Color | null;
  rematchRoomCode: string | null;
  rematchMatchId: string | null;
  savedGameId: string | null;
  ratingChanges: MatchRatingChangeView | null;
  sockets: Map<string, Set<RealtimeSocketLike>>;
  abortTimer: ReturnType<typeof setTimeout> | null;
  clockTimer: ReturnType<typeof setTimeout> | null;
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
}

export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}

export function sendJson(socket: RealtimeSocketLike, payload: unknown): void {
  if (socket.readyState === 1) {
    socket.send(JSON.stringify(payload));
  }
}

export function broadcastRoom(room: ActiveRoom, event: unknown): void {
  for (const set of room.sockets.values()) {
    for (const socket of set) {
      sendJson(socket, event);
    }
  }
}

export function buildMatchSnapshot(input: {
  id: string;
  roomCode: string;
  kind: 'private' | 'ranked';
  timeControlKey: TimeControlKey;
  category: TimeControlCategory;
  initialTimeMs: number | null;
  incrementMs: number;
  status: MatchStatus;
  result: string;
  terminationReason: string | null;
  white: { key: string; name: string; isGuest: boolean; elo?: number; connected: boolean };
  black: { key: string; name: string; isGuest: boolean; elo?: number; connected: boolean } | null;
  startingFen: string;
  currentFen: string;
  pgn: string;
  moves: MoveRecord[];
  turn: Color;
  whiteTimeMs: number | null;
  blackTimeMs: number | null;
  drawOfferFrom: Color | null;
  rematchOfferFrom: Color | null;
  rematchRoomCode: string | null;
  savedGameId: string | null;
  ratingChanges: MatchRatingChangeView | null;
}): MatchStateSnapshot {
  return {
    ...input,
    serverNow: Date.now(),
  };
}

export function roomToSnapshot(
  room: ActiveRoom,
  clocks: { whiteTimeMs: number | null; blackTimeMs: number | null },
): MatchStateSnapshot {
  const whiteSockets = room.sockets.get(room.white.key);
  const blackSockets = room.black ? room.sockets.get(room.black.key) : undefined;
  return buildMatchSnapshot({
    id: room.id,
    roomCode: room.roomCode,
    kind: room.kind,
    timeControlKey: room.timeControl.key,
    category: room.timeControl.category,
    initialTimeMs: room.timeControl.initialTimeMs,
    incrementMs: room.timeControl.incrementMs,
    status: room.status,
    result: room.result,
    terminationReason: room.terminationReason,
    white: {
      key: room.white.key,
      name: room.white.participant.displayName,
      isGuest: room.white.participant.kind === 'guest',
      elo: room.white.elo,
      connected: Boolean(whiteSockets && whiteSockets.size > 0),
    },
    black: room.black
      ? {
          key: room.black.key,
          name: room.black.participant.displayName,
          isGuest: room.black.participant.kind === 'guest',
          elo: room.black.elo,
          connected: Boolean(blackSockets && blackSockets.size > 0),
        }
      : null,
    startingFen: room.startingFen,
    currentFen: room.currentFen,
    pgn: room.pgn,
    moves: room.moves,
    turn: room.turn,
    whiteTimeMs: clocks.whiteTimeMs,
    blackTimeMs: clocks.blackTimeMs,
    drawOfferFrom: room.drawOfferFrom,
    rematchOfferFrom: room.rematchOfferFrom,
    rematchRoomCode: room.rematchRoomCode,
    savedGameId: room.savedGameId,
    ratingChanges: room.ratingChanges,
  });
}

export async function rowToSnapshot(
  row: typeof matches.$inferSelect,
  rankingGateway: RankingRealtimeGateway,
): Promise<MatchStateSnapshot> {
  const whiteKey = row.whiteUserId
    ? `user:${row.whiteUserId}`
    : `guest:${row.whiteGuestId ?? ''}`;
  const blackKey = row.blackUserId
    ? `user:${row.blackUserId}`
    : row.blackGuestId
      ? `guest:${row.blackGuestId}`
      : null;
  const ratingChanges =
    row.kind === 'ranked' ? await rankingGateway.getMatchRatingChange(row.id) : null;

  return buildMatchSnapshot({
    id: row.id,
    roomCode: row.roomCode,
    kind: row.kind as 'private' | 'ranked',
    timeControlKey: row.timeControlKey as TimeControlKey,
    category: row.category as TimeControlCategory,
    initialTimeMs: row.initialTimeMs,
    incrementMs: row.incrementMs,
    status: row.status as MatchStatus,
    result: row.result,
    terminationReason: row.terminationReason,
    white: {
      key: whiteKey,
      name: row.whiteName,
      isGuest: !row.whiteUserId,
      connected: false,
    },
    black: blackKey
      ? {
          key: blackKey,
          name: row.blackName ?? 'Opponent',
          isGuest: !row.blackUserId,
          connected: false,
        }
      : null,
    startingFen: row.startingFen,
    currentFen: row.currentFen,
    pgn: row.pgn,
    moves: row.movesJson,
    turn: row.turn as Color,
    whiteTimeMs: row.whiteTimeMs,
    blackTimeMs: row.blackTimeMs,
    drawOfferFrom: null,
    rematchOfferFrom: null,
    rematchRoomCode: null,
    savedGameId: row.savedGameId,
    ratingChanges,
  });
}

export function pruneEndedRooms(
  roomsByCode: Map<string, ActiveRoom>,
  roomsById: Map<string, ActiveRoom>,
  maxActiveRooms: number,
): void {
  if (roomsByCode.size < maxActiveRooms) {
    return;
  }
  for (const [code, existing] of roomsByCode.entries()) {
    if (existing.status !== 'waiting' && existing.status !== 'in_progress') {
      let activeSocketCount = 0;
      for (const set of existing.sockets.values()) {
        activeSocketCount += set.size;
      }
      if (activeSocketCount === 0) {
        roomsByCode.delete(code);
        roomsById.delete(existing.id);
      }
    }
  }
  if (roomsByCode.size >= maxActiveRooms) {
    throw new ConflictError('Server room capacity reached, please try again later', 'ROOM_LIMIT');
  }
}

export async function insertRoomRecord(
  db: ServerDb,
  timings: RealtimeTimingConfig,
  params: {
    kind: 'private' | 'ranked';
    timeControl: TimeControlSpec;
    white: SeatInfo;
    black: SeatInfo | null;
    status: MatchStatus;
  },
): Promise<ActiveRoom> {
  const roomCode = generateRoomCode();
  const now = new Date();
  const startingFen = INITIAL_FEN;
  const effectiveInitialTimeMs =
    params.timeControl.initialTimeMs !== null
      ? (timings.initialTimeOverrideMs ?? params.timeControl.initialTimeMs)
      : null;

  const [inserted] = await db
    .insert(matches)
    .values({
      roomCode,
      kind: params.kind,
      timeControlKey: params.timeControl.key,
      category: params.timeControl.category,
      initialTimeMs: effectiveInitialTimeMs,
      incrementMs: params.timeControl.incrementMs,
      status: params.status,
      result: '*',
      whiteUserId:
        params.white.participant.kind === 'user' ? params.white.participant.userId : null,
      whiteGuestId:
        params.white.participant.kind === 'guest' ? params.white.participant.guestId : null,
      whiteName: params.white.participant.displayName,
      blackUserId:
        params.black?.participant.kind === 'user' ? params.black.participant.userId : null,
      blackGuestId:
        params.black?.participant.kind === 'guest' ? params.black.participant.guestId : null,
      blackName: params.black ? params.black.participant.displayName : null,
      startingFen,
      currentFen: startingFen,
      pgn: '',
      movesJson: [],
      whiteTimeMs: effectiveInitialTimeMs,
      blackTimeMs: effectiveInitialTimeMs,
      turn: 'w',
      startedAt: params.status === 'in_progress' ? now : null,
    })
    .returning();

  if (!inserted) {
    throw new Error('Failed to create match record');
  }

  const positionCounts = new Map<string, number>();
  positionCounts.set(getPositionRepetitionKey(startingFen), 1);

  return {
    id: inserted.id,
    roomCode,
    kind: params.kind,
    timeControl: params.timeControl,
    status: params.status,
    result: '*',
    terminationReason: null,
    white: params.white,
    black: params.black,
    startingFen,
    currentFen: startingFen,
    moves: [],
    pgn: '',
    positionCounts,
    turn: 'w',
    whiteTimeMs: effectiveInitialTimeMs,
    blackTimeMs: effectiveInitialTimeMs,
    lastClockTickAt: null,
    startedAt: params.status === 'in_progress' ? now : null,
    endedAt: null,
    drawOfferFrom: null,
    rematchOfferFrom: null,
    rematchRoomCode: null,
    rematchMatchId: null,
    savedGameId: null,
    ratingChanges: null,
    sockets: new Map(),
    abortTimer: null,
    clockTimer: null,
    disconnectTimers: new Map(),
  };
}

export async function persistRoomRecord(db: ServerDb, room: ActiveRoom): Promise<void> {
  await db
    .update(matches)
    .set({
      status: room.status,
      result: room.result,
      terminationReason: room.terminationReason,
      blackUserId:
        room.black?.participant.kind === 'user' ? room.black.participant.userId : null,
      blackGuestId:
        room.black?.participant.kind === 'guest' ? room.black.participant.guestId : null,
      blackName: room.black ? room.black.participant.displayName : null,
      currentFen: room.currentFen,
      pgn: room.pgn,
      movesJson: room.moves,
      whiteTimeMs: room.whiteTimeMs,
      blackTimeMs: room.blackTimeMs,
      turn: room.turn,
      startedAt: room.startedAt,
      endedAt: room.endedAt,
      rematchMatchId: room.rematchMatchId,
      savedGameId: room.savedGameId,
      updatedAt: new Date(),
    })
    .where(eq(matches.id, room.id));
}

export async function loadRoomFromDbByCode(
  db: ServerDb,
  rankingGateway: RankingRealtimeGateway,
  code: string,
): Promise<ActiveRoom | null> {
  const [row] = await db.select().from(matches).where(eq(matches.roomCode, code)).limit(1);
  if (!row) {
    return null;
  }

  const tc = getTimeControl(row.timeControlKey);
  if (!tc) {
    return null;
  }

  const whiteParticipant: ParticipantIdentity = row.whiteUserId
    ? { kind: 'user', userId: row.whiteUserId, displayName: row.whiteName }
    : { kind: 'guest', guestId: row.whiteGuestId ?? '', displayName: row.whiteName };

  const blackParticipant: ParticipantIdentity | null = row.blackUserId
    ? { kind: 'user', userId: row.blackUserId, displayName: row.blackName ?? 'Opponent' }
    : row.blackGuestId
      ? { kind: 'guest', guestId: row.blackGuestId, displayName: row.blackName ?? 'Guest' }
      : null;

  const positionCounts = new Map<string, number>();
  positionCounts.set(getPositionRepetitionKey(row.startingFen), 1);
  for (const mv of row.movesJson) {
    const pKey = getPositionRepetitionKey(mv.fenAfter);
    positionCounts.set(pKey, (positionCounts.get(pKey) ?? 0) + 1);
  }

  const status = row.status as MatchStatus;
  return {
    id: row.id,
    roomCode: row.roomCode,
    kind: row.kind as 'private' | 'ranked',
    timeControl: tc,
    status,
    result: row.result as '1-0' | '0-1' | '1/2-1/2' | '*',
    terminationReason: row.terminationReason,
    white: { participant: whiteParticipant, key: participantKey(whiteParticipant) },
    black: blackParticipant
      ? { participant: blackParticipant, key: participantKey(blackParticipant) }
      : null,
    startingFen: row.startingFen,
    currentFen: row.currentFen,
    moves: row.movesJson,
    pgn: row.pgn,
    positionCounts,
    turn: row.turn as Color,
    whiteTimeMs: row.whiteTimeMs,
    blackTimeMs: row.blackTimeMs,
    lastClockTickAt: status === 'in_progress' && row.movesJson.length > 0 ? Date.now() : null,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    drawOfferFrom: null,
    rematchOfferFrom: null,
    rematchRoomCode: null,
    rematchMatchId: row.rematchMatchId,
    savedGameId: row.savedGameId,
    ratingChanges:
      row.kind === 'ranked' && (status === 'finished' || status === 'abandoned')
        ? await rankingGateway.getMatchRatingChange(row.id)
        : null,
    sockets: new Map(),
    abortTimer: null,
    clockTimer: null,
    disconnectTimers: new Map(),
  };
}

export async function fetchMatchSnapshotByCode(
  db: ServerDb,
  rankingGateway: RankingRealtimeGateway,
  code: string,
): Promise<MatchStateSnapshot> {
  const [row] = await db.select().from(matches).where(eq(matches.roomCode, code)).limit(1);
  if (!row) {
    throw new NotFoundError('Room not found', 'ROOM_NOT_FOUND');
  }
  return rowToSnapshot(row, rankingGateway);
}

export async function fetchMatchSnapshotById(
  db: ServerDb,
  rankingGateway: RankingRealtimeGateway,
  matchId: string,
): Promise<MatchStateSnapshot> {
  const [row] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!row) {
    throw new NotFoundError('Match not found', 'MATCH_NOT_FOUND');
  }
  return rowToSnapshot(row, rankingGateway);
}
