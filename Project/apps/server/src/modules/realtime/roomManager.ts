import crypto from 'node:crypto';
import {
  INITIAL_FEN,
  applyMove,
  exportPgn,
  type Color,
  type MoveRecord,
  type PieceType,
  type Square,
} from '@chess/chess-core';
import { eq } from 'drizzle-orm';
import type { ServerDb } from '../../shared/db.js';

export interface RealtimeSocketLike {
  readonly readyState: number;
  send(data: string): void;
}
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors.js';
import type { EventBus } from '../../shared/events.js';
import { participantKey, type ParticipantIdentity } from './guestAuth.js';
import { matches } from './schema.js';
import {
  getTimeControl,
  type TimeControlCategory,
  type TimeControlKey,
  type TimeControlSpec,
} from './timeControls.js';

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
  getMatchRatingChange(matchId: string): Promise<{
    white?: { before: number; after: number; delta: number };
    black?: { before: number; after: number; delta: number };
  } | null>;
}

export type MatchStatus = 'waiting' | 'in_progress' | 'aborted' | 'finished' | 'abandoned';

export interface MatchRatingChangeView {
  white?: { before: number; after: number; delta: number };
  black?: { before: number; after: number; delta: number };
}

export interface MatchStateSnapshot {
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
  white: {
    key: string;
    name: string;
    isGuest: boolean;
    elo?: number;
    connected: boolean;
  };
  black: {
    key: string;
    name: string;
    isGuest: boolean;
    elo?: number;
    connected: boolean;
  } | null;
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
  serverNow: number;
}

interface SeatInfo {
  participant: ParticipantIdentity;
  key: string;
  elo?: number;
}

interface ActiveRoom {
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

interface QueueEntry {
  participant: ParticipantIdentity;
  key: string;
  elo: number;
  socket: RealtimeSocketLike;
  joinedAt: number;
}

function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}

function sendJson(socket: RealtimeSocketLike, payload: unknown): void {
  if (socket.readyState === 1) {
    socket.send(JSON.stringify(payload));
  }
}

export class RealtimeRoomManager {
  private readonly roomsByCode = new Map<string, ActiveRoom>();
  private readonly roomsById = new Map<string, ActiveRoom>();
  private readonly queues = new Map<TimeControlKey, QueueEntry[]>();
  private readonly socketRooms = new Map<RealtimeSocketLike, Set<string>>();
  private readonly socketIdentities = new Map<RealtimeSocketLike, ParticipantIdentity>();
  private readonly timings: RealtimeTimingConfig;

  constructor(
    private readonly db: ServerDb,
    private readonly eventBus: EventBus,
    private readonly gamesGateway: GamesRealtimeGateway,
    private readonly rankingGateway: RankingRealtimeGateway,
    timings?: Partial<RealtimeTimingConfig>,
  ) {
    this.timings = {
      ...DEFAULT_REALTIME_TIMINGS,
      ...timings,
    };
  }

  dispose(): void {
    for (const room of this.roomsByCode.values()) {
      this.clearAllRoomTimers(room);
    }
    this.roomsByCode.clear();
    this.roomsById.clear();
    this.queues.clear();
    this.socketRooms.clear();
    this.socketIdentities.clear();
  }

  private clearAllRoomTimers(room: ActiveRoom): void {
    if (room.abortTimer) {
      clearTimeout(room.abortTimer);
      room.abortTimer = null;
    }
    if (room.clockTimer) {
      clearTimeout(room.clockTimer);
      room.clockTimer = null;
    }
    for (const timer of room.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    room.disconnectTimers.clear();
  }

  private computeLiveClocks(room: ActiveRoom): {
    whiteTimeMs: number | null;
    blackTimeMs: number | null;
  } {
    if (
      room.timeControl.initialTimeMs === null ||
      room.whiteTimeMs === null ||
      room.blackTimeMs === null
    ) {
      return { whiteTimeMs: null, blackTimeMs: null };
    }
    if (room.status !== 'in_progress' || room.lastClockTickAt === null || room.moves.length === 0) {
      return { whiteTimeMs: room.whiteTimeMs, blackTimeMs: room.blackTimeMs };
    }
    const elapsed = Math.max(0, Date.now() - room.lastClockTickAt);
    if (room.turn === 'w') {
      return {
        whiteTimeMs: Math.max(0, room.whiteTimeMs - elapsed),
        blackTimeMs: room.blackTimeMs,
      };
    }
    return {
      whiteTimeMs: room.whiteTimeMs,
      blackTimeMs: Math.max(0, room.blackTimeMs - elapsed),
    };
  }

  private toSnapshot(room: ActiveRoom): MatchStateSnapshot {
    const clocks = this.computeLiveClocks(room);
    const whiteSockets = room.sockets.get(room.white.key);
    const blackSockets = room.black ? room.sockets.get(room.black.key) : undefined;
    return {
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
      serverNow: Date.now(),
    };
  }

  private broadcastRoom(room: ActiveRoom, event: unknown): void {
    for (const set of room.sockets.values()) {
      for (const socket of set) {
        sendJson(socket, event);
      }
    }
  }

  private broadcastState(room: ActiveRoom): void {
    this.broadcastRoom(room, {
      type: 'match:state',
      match: this.toSnapshot(room),
    });
  }

  private async persistRoom(room: ActiveRoom): Promise<void> {
    await this.db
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

  private scheduleFirstMoveAbort(room: ActiveRoom): void {
    if (room.abortTimer) {
      clearTimeout(room.abortTimer);
      room.abortTimer = null;
    }
    if (room.status !== 'in_progress' || room.moves.length >= 2) {
      return;
    }
    room.abortTimer = setTimeout(() => {
      void this.abortMatch(room);
    }, this.timings.firstMoveAbortMs);
  }

  private scheduleClockTimeout(room: ActiveRoom): void {
    if (room.clockTimer) {
      clearTimeout(room.clockTimer);
      room.clockTimer = null;
    }
    if (
      room.status !== 'in_progress' ||
      room.timeControl.initialTimeMs === null ||
      room.moves.length === 0
    ) {
      return;
    }
    const remaining = room.turn === 'w' ? room.whiteTimeMs : room.blackTimeMs;
    if (remaining === null) {
      return;
    }
    room.clockTimer = setTimeout(() => {
      void this.handleTimeout(room, room.turn);
    }, Math.max(10, remaining));
  }

  private async abortMatch(room: ActiveRoom): Promise<void> {
    if (room.status !== 'in_progress' || room.moves.length >= 2) {
      return;
    }
    this.clearAllRoomTimers(room);
    room.status = 'aborted';
    room.result = '*';
    room.terminationReason = 'aborted';
    room.endedAt = new Date();
    await this.persistRoom(room);
    this.broadcastState(room);
  }

  private async handleTimeout(room: ActiveRoom, timedOutColor: Color): Promise<void> {
    if (room.status !== 'in_progress' || room.turn !== timedOutColor) {
      return;
    }
    if (timedOutColor === 'w') {
      room.whiteTimeMs = 0;
    } else {
      room.blackTimeMs = 0;
    }
    const result: '1-0' | '0-1' = timedOutColor === 'w' ? '0-1' : '1-0';
    await this.finalizeMatch(room, 'finished', result, 'timeout');
  }

  private async finalizeMatch(
    room: ActiveRoom,
    finalStatus: 'finished' | 'abandoned',
    result: '1-0' | '0-1' | '1/2-1/2',
    terminationReason: string,
  ): Promise<void> {
    if (room.status !== 'in_progress') {
      return;
    }
    this.clearAllRoomTimers(room);
    room.status = finalStatus;
    room.result = result;
    room.terminationReason = terminationReason;
    room.drawOfferFrom = null;
    room.endedAt = new Date();
    room.pgn = exportPgn({
      moves: room.moves,
      startingFen: room.startingFen,
      headers: {
        Event: room.kind === 'ranked' ? 'Chess Review Ranked' : 'Chess Review Casual',
        White: room.white.participant.displayName,
        Black: room.black?.participant.displayName ?? 'Opponent',
        Result: result,
      },
      result,
    });

    const whiteUserId =
      room.white.participant.kind === 'user' ? room.white.participant.userId : null;
    const blackUserId =
      room.black?.participant.kind === 'user' ? room.black.participant.userId : null;

    if (whiteUserId || blackUserId) {
      const saved = await this.gamesGateway.createOnlineGame({
        matchId: room.id,
        whiteUserId,
        blackUserId,
        white: room.white.participant.displayName,
        black: room.black?.participant.displayName ?? 'Opponent',
        result,
        pgn: room.pgn,
        startingFen: room.startingFen,
        finalFen: room.currentFen,
        playedAt: room.endedAt.toISOString(),
      });
      if (saved) {
        room.savedGameId = saved.id;
      }
    }

    await this.eventBus.emit('match.finished', {
      matchId: room.id,
      kind: room.kind,
      category: room.timeControl.category,
      timeControlKey: room.timeControl.key,
      whiteUserId,
      blackUserId,
      whiteName: room.white.participant.displayName,
      blackName: room.black?.participant.displayName ?? 'Opponent',
      result,
      terminationReason,
      pgn: room.pgn,
      startingFen: room.startingFen,
      finalFen: room.currentFen,
      playedAt: room.endedAt.toISOString(),
    });

    if (room.kind === 'ranked') {
      room.ratingChanges = await this.rankingGateway.getMatchRatingChange(room.id);
    }

    await this.persistRoom(room);
    this.broadcastState(room);
  }

  private async insertNewMatchRecord(params: {
    kind: 'private' | 'ranked';
    timeControl: TimeControlSpec;
    white: SeatInfo;
    black: SeatInfo | null;
    status: MatchStatus;
  }): Promise<ActiveRoom> {
    if (this.roomsByCode.size >= this.timings.maxActiveRooms) {
      // Prune ended rooms before rejecting
      for (const [code, existing] of this.roomsByCode.entries()) {
        if (existing.status !== 'waiting' && existing.status !== 'in_progress') {
          let activeSocketCount = 0;
          for (const set of existing.sockets.values()) {
            activeSocketCount += set.size;
          }
          if (activeSocketCount === 0) {
            this.roomsByCode.delete(code);
            this.roomsById.delete(existing.id);
          }
        }
      }
      if (this.roomsByCode.size >= this.timings.maxActiveRooms) {
        throw new ConflictError('Server room capacity reached, please try again later', 'ROOM_LIMIT');
      }
    }

    const roomCode = generateRoomCode();
    const now = new Date();
    const startingFen = INITIAL_FEN;
    const effectiveInitialTimeMs =
      params.timeControl.initialTimeMs !== null
        ? (this.timings.initialTimeOverrideMs ?? params.timeControl.initialTimeMs)
        : null;
    const [inserted] = await this.db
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
    positionCounts.set(positionKey(startingFen), 1);

    const room: ActiveRoom = {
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

    this.roomsByCode.set(roomCode, room);
    this.roomsById.set(room.id, room);

    if (room.status === 'in_progress') {
      this.scheduleFirstMoveAbort(room);
    }

    return room;
  }

  async createPrivateRoom(
    creator: ParticipantIdentity,
    timeControlKey: string,
  ): Promise<MatchStateSnapshot> {
    const tc = getTimeControl(timeControlKey);
    if (!tc) {
      throw new BadRequestError('Invalid time control', 'INVALID_TIME_CONTROL');
    }

    const creatorKey = participantKey(creator);
    const waitingRooms: ActiveRoom[] = [];
    for (const room of this.roomsByCode.values()) {
      if (room.status === 'waiting' && room.white.key === creatorKey) {
        waitingRooms.push(room);
      }
    }
    while (waitingRooms.length >= this.timings.maxWaitingRoomsPerPlayer) {
      const oldest = waitingRooms.shift();
      if (oldest) {
        await this.cancelWaitingRoomInternal(oldest);
      }
    }

    const room = await this.insertNewMatchRecord({
      kind: 'private',
      timeControl: tc,
      white: { participant: creator, key: creatorKey },
      black: null,
      status: 'waiting',
    });

    return this.toSnapshot(room);
  }

  private async cancelWaitingRoomInternal(room: ActiveRoom): Promise<void> {
    if (room.status !== 'waiting') {
      return;
    }
    this.clearAllRoomTimers(room);
    room.status = 'aborted';
    room.result = '*';
    room.terminationReason = 'aborted';
    room.endedAt = new Date();
    await this.persistRoom(room);
    this.broadcastState(room);
    this.roomsByCode.delete(room.roomCode);
    this.roomsById.delete(room.id);
  }

  async cancelWaitingRoom(
    participant: ParticipantIdentity,
    rawCode: string,
  ): Promise<void> {
    const code = rawCode.trim().toUpperCase();
    const room = await this.ensureRoomLoaded(code);
    if (!room) {
      throw new NotFoundError('Room not found', 'ROOM_NOT_FOUND');
    }
    const key = participantKey(participant);
    if (room.white.key !== key) {
      throw new ForbiddenError('Only the room creator can close a waiting room', 'NOT_ROOM_CREATOR');
    }
    if (room.status !== 'waiting') {
      throw new ConflictError('Only waiting rooms can be closed', 'ROOM_NOT_WAITING');
    }
    await this.cancelWaitingRoomInternal(room);
  }

  listActiveRoomsForParticipant(participant: ParticipantIdentity): MatchStateSnapshot[] {
    const key = participantKey(participant);
    const results: MatchStateSnapshot[] = [];
    for (const room of this.roomsByCode.values()) {
      if (
        (room.status === 'waiting' || room.status === 'in_progress') &&
        (room.white.key === key || room.black?.key === key)
      ) {
        results.push(this.toSnapshot(room));
      }
    }
    return results.reverse();
  }

  private async ensureRoomLoaded(rawCode: string): Promise<ActiveRoom | null> {
    const code = rawCode.trim().toUpperCase();
    const cached = this.roomsByCode.get(code);
    if (cached) {
      return cached;
    }

    const [row] = await this.db
      .select()
      .from(matches)
      .where(eq(matches.roomCode, code))
      .limit(1);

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

    const whiteSeat: SeatInfo = {
      participant: whiteParticipant,
      key: participantKey(whiteParticipant),
    };
    const blackSeat: SeatInfo | null = blackParticipant
      ? { participant: blackParticipant, key: participantKey(blackParticipant) }
      : null;

    const positionCounts = new Map<string, number>();
    positionCounts.set(positionKey(row.startingFen), 1);
    for (const mv of row.movesJson) {
      const pKey = positionKey(mv.fenAfter);
      positionCounts.set(pKey, (positionCounts.get(pKey) ?? 0) + 1);
    }

    const status = row.status as MatchStatus;
    const room: ActiveRoom = {
      id: row.id,
      roomCode: row.roomCode,
      kind: row.kind as 'private' | 'ranked',
      timeControl: tc,
      status,
      result: row.result as '1-0' | '0-1' | '1/2-1/2' | '*',
      terminationReason: row.terminationReason,
      white: whiteSeat,
      black: blackSeat,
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
          ? await this.rankingGateway.getMatchRatingChange(row.id)
          : null,
      sockets: new Map(),
      abortTimer: null,
      clockTimer: null,
      disconnectTimers: new Map(),
    };

    this.roomsByCode.set(room.roomCode, room);
    this.roomsById.set(room.id, room);

    if (status === 'in_progress') {
      if (room.moves.length < 2) {
        this.scheduleFirstMoveAbort(room);
      }
      this.scheduleClockTimeout(room);
    }

    return room;
  }

  async joinPrivateRoom(
    joiner: ParticipantIdentity,
    rawCode: string,
  ): Promise<MatchStateSnapshot> {
    const code = rawCode.trim().toUpperCase();
    const room = await this.ensureRoomLoaded(code);
    if (!room) {
      throw new NotFoundError('Room not found', 'ROOM_NOT_FOUND');
    }

    const joinerKey = participantKey(joiner);
    if (room.white.key === joinerKey || room.black?.key === joinerKey) {
      return this.toSnapshot(room);
    }

    if (room.status !== 'waiting' || room.black !== null) {
      throw new ConflictError('Room is already full or closed', 'ROOM_FULL');
    }

    room.black = { participant: joiner, key: joinerKey };
    room.status = 'in_progress';
    room.startedAt = new Date();
    await this.persistRoom(room);
    this.scheduleFirstMoveAbort(room);
    this.broadcastState(room);

    return this.toSnapshot(room);
  }

  async getRoomSnapshot(rawCode: string): Promise<MatchStateSnapshot> {
    const code = rawCode.trim().toUpperCase();
    const active = this.roomsByCode.get(code);
    if (active) {
      return this.toSnapshot(active);
    }

    const [row] = await this.db
      .select()
      .from(matches)
      .where(eq(matches.roomCode, code))
      .limit(1);

    if (!row) {
      throw new NotFoundError('Room not found', 'ROOM_NOT_FOUND');
    }

    return this.rowToSnapshot(row);
  }

  async getMatchSnapshotById(matchId: string): Promise<MatchStateSnapshot> {
    const active = this.roomsById.get(matchId);
    if (active) {
      return this.toSnapshot(active);
    }
    const [row] = await this.db
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!row) {
      throw new NotFoundError('Match not found', 'MATCH_NOT_FOUND');
    }
    return this.rowToSnapshot(row);
  }

  private async rowToSnapshot(row: typeof matches.$inferSelect): Promise<MatchStateSnapshot> {
    const whiteKey = row.whiteUserId
      ? `user:${row.whiteUserId}`
      : `guest:${row.whiteGuestId ?? ''}`;
    const blackKey = row.blackUserId
      ? `user:${row.blackUserId}`
      : row.blackGuestId
        ? `guest:${row.blackGuestId}`
        : null;
    const ratingChanges =
      row.kind === 'ranked' ? await this.rankingGateway.getMatchRatingChange(row.id) : null;

    return {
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
      serverNow: Date.now(),
    };
  }

  attachSocketIdentity(socket: RealtimeSocketLike, participant: ParticipantIdentity): void {
    this.socketIdentities.set(socket, participant);
    if (!this.socketRooms.has(socket)) {
      this.socketRooms.set(socket, new Set());
    }
  }

  private detachSocketFromOtherRooms(
    socket: RealtimeSocketLike,
    participant: ParticipantIdentity,
    keepRoomCode: string | null,
  ): void {
    const key = participantKey(participant);
    const joinedCodes = this.socketRooms.get(socket);
    if (!joinedCodes) return;
    for (const prevCode of Array.from(joinedCodes)) {
      if (keepRoomCode && prevCode === keepRoomCode) continue;
      joinedCodes.delete(prevCode);
      const prevRoom = this.roomsByCode.get(prevCode);
      if (prevRoom) {
        const set = prevRoom.sockets.get(key);
        if (set) {
          set.delete(socket);
          if (set.size === 0) {
            prevRoom.sockets.delete(key);
          }
        }
      }
    }
  }

  handleLeaveRoomSocket(
    socket: RealtimeSocketLike,
    participant: ParticipantIdentity,
    rawCode?: string,
  ): void {
    if (!rawCode) {
      this.detachSocketFromOtherRooms(socket, participant, null);
      return;
    }
    const code = rawCode.trim().toUpperCase();
    const key = participantKey(participant);
    this.socketRooms.get(socket)?.delete(code);
    const room = this.roomsByCode.get(code);
    if (room) {
      const set = room.sockets.get(key);
      if (set) {
        set.delete(socket);
        if (set.size === 0) {
          room.sockets.delete(key);
        }
      }
    }
  }

  private attachSocketToRoom(socket: RealtimeSocketLike, room: ActiveRoom, participant: ParticipantIdentity): void {
    this.detachSocketFromOtherRooms(socket, participant, room.roomCode);
    const key = participantKey(participant);
    let set = room.sockets.get(key);
    if (!set) {
      set = new Set();
      room.sockets.set(key, set);
    }
    set.add(socket);

    let joinedCodes = this.socketRooms.get(socket);
    if (!joinedCodes) {
      joinedCodes = new Set();
      this.socketRooms.set(socket, joinedCodes);
    }
    joinedCodes.add(room.roomCode);

    const pendingDisconnect = room.disconnectTimers.get(key);
    if (pendingDisconnect) {
      clearTimeout(pendingDisconnect);
      room.disconnectTimers.delete(key);
      this.broadcastRoom(room, {
        type: 'player:reconnected',
        roomCode: room.roomCode,
        playerKey: key,
      });
    }
  }

  async handleJoinRoomSocket(
    socket: RealtimeSocketLike,
    participant: ParticipantIdentity,
    rawCode: string,
  ): Promise<void> {
    const code = rawCode.trim().toUpperCase();
    const room = await this.ensureRoomLoaded(code);
    if (!room) {
      sendJson(socket, {
        type: 'error',
        code: 'ROOM_NOT_FOUND',
        message: 'Room not found',
      });
      return;
    }

    const key = participantKey(participant);
    const isPlayer = room.white.key === key || room.black?.key === key;
    if (!isPlayer) {
      // Allow auto-joining a waiting private room via WebSocket room:join as well
      if (room.kind === 'private' && room.status === 'waiting' && room.black === null) {
        await this.joinPrivateRoom(participant, code);
      }
    }

    this.attachSocketToRoom(socket, room, participant);
    this.broadcastState(room);
  }

  async handleJoinQueue(
    socket: RealtimeSocketLike,
    participant: ParticipantIdentity,
    timeControlKey: string,
  ): Promise<void> {
    if (participant.kind !== 'user') {
      sendJson(socket, {
        type: 'error',
        code: 'AUTH_REQUIRED_FOR_RANKED',
        message: 'Ranked matchmaking requires an authenticated account.',
      });
      return;
    }

    const tc = getTimeControl(timeControlKey);
    if (!tc || !tc.rankedAllowed || tc.category === 'casual') {
      sendJson(socket, {
        type: 'error',
        code: 'INVALID_TIME_CONTROL',
        message: 'Ranked matchmaking supports Bullet, Blitz, and Rapid time controls.',
      });
      return;
    }

    // Remove from any existing queues first
    this.handleLeaveQueue(socket, participant);

    const elo = await this.rankingGateway.getRatingForUser(participant.userId, tc.category);
    const key = participantKey(participant);
    const queue = (this.queues.get(tc.key) ?? []).filter((entry) => entry.socket.readyState === 1);

    // Find another player in queue (different userId) with closest Elo
    let opponentIdx = -1;
    let bestEloDiff = Number.POSITIVE_INFINITY;
    for (let i = 0; i < queue.length; i += 1) {
      const entry = queue[i]!;
      if (entry.key === key) {
        continue;
      }
      const diff = Math.abs(entry.elo - elo);
      if (diff < bestEloDiff) {
        bestEloDiff = diff;
        opponentIdx = i;
      }
    }
    if (opponentIdx === -1) {
      queue.push({
        participant,
        key,
        elo,
        socket,
        joinedAt: Date.now(),
      });
      this.queues.set(tc.key, queue);
      sendJson(socket, {
        type: 'queue:waiting',
        timeControlKey: tc.key,
        elo,
        queueSize: queue.length,
      });
      return;
    }

    const [opponent] = queue.splice(opponentIdx, 1);
    this.queues.set(tc.key, queue);
    if (!opponent) {
      return;
    }

    const assignOpponentWhite = crypto.randomInt(0, 2) === 0;
    const whiteSeat: SeatInfo = assignOpponentWhite
      ? { participant: opponent.participant, key: opponent.key, elo: opponent.elo }
      : { participant, key, elo };
    const blackSeat: SeatInfo = assignOpponentWhite
      ? { participant, key, elo }
      : { participant: opponent.participant, key: opponent.key, elo: opponent.elo };

    const room = await this.insertNewMatchRecord({
      kind: 'ranked',
      timeControl: tc,
      white: whiteSeat,
      black: blackSeat,
      status: 'in_progress',
    });

    this.attachSocketToRoom(opponent.socket, room, opponent.participant);
    this.attachSocketToRoom(socket, room, participant);

    const snapshot = this.toSnapshot(room);
    sendJson(opponent.socket, { type: 'queue:matched', match: snapshot });
    sendJson(socket, { type: 'queue:matched', match: snapshot });
    this.broadcastState(room);
  }

  handleLeaveQueue(socket: RealtimeSocketLike, participant?: ParticipantIdentity): void {
    const key = participant ? participantKey(participant) : null;
    for (const [tcKey, entries] of this.queues.entries()) {
      const filtered = entries.filter(
        (entry) => entry.socket !== socket && (key ? entry.key !== key : true),
      );
      this.queues.set(tcKey, filtered);
    }
    sendJson(socket, { type: 'queue:left' });
  }

  private getParticipantColor(room: ActiveRoom, participant: ParticipantIdentity): Color | null {
    const key = participantKey(participant);
    if (room.white.key === key) return 'w';
    if (room.black?.key === key) return 'b';
    return null;
  }

  async handleMove(
    socket: RealtimeSocketLike,
    participant: ParticipantIdentity,
    payload: {
      roomCode: string;
      from: string;
      to: string;
      promotion?: PieceType;
    },
  ): Promise<void> {
    const room = await this.ensureRoomLoaded(payload.roomCode);
    if (!room) {
      sendJson(socket, { type: 'error', code: 'ROOM_NOT_FOUND', message: 'Room not found' });
      return;
    }

    if (room.status !== 'in_progress') {
      sendJson(socket, {
        type: 'error',
        code: 'MATCH_NOT_ACTIVE',
        message: 'Match is not active',
      });
      return;
    }

    const playerColor = this.getParticipantColor(room, participant);
    if (!playerColor) {
      sendJson(socket, {
        type: 'error',
        code: 'NOT_A_PLAYER',
        message: 'Only match participants can make moves',
      });
      return;
    }

    if (playerColor !== room.turn) {
      sendJson(socket, {
        type: 'error',
        code: 'NOT_YOUR_TURN',
        message: 'It is not your turn',
      });
      return;
    }

    // Deduct elapsed clock time if clock has started (from 2nd ply onward)
    const now = Date.now();
    if (
      room.timeControl.initialTimeMs !== null &&
      room.moves.length >= 1 &&
      room.lastClockTickAt !== null
    ) {
      const elapsed = Math.max(0, now - room.lastClockTickAt);
      if (playerColor === 'w' && room.whiteTimeMs !== null) {
        room.whiteTimeMs = Math.max(0, room.whiteTimeMs - elapsed);
        if (room.whiteTimeMs <= 0) {
          await this.handleTimeout(room, 'w');
          return;
        }
      } else if (playerColor === 'b' && room.blackTimeMs !== null) {
        room.blackTimeMs = Math.max(0, room.blackTimeMs - elapsed);
        if (room.blackTimeMs <= 0) {
          await this.handleTimeout(room, 'b');
          return;
        }
      }
    }

    const applied = applyMove(
      room.currentFen,
      {
        from: payload.from as Square,
        to: payload.to as Square,
        promotion: payload.promotion,
      },
      room.moves.length + 1,
    );

    if (!applied) {
      sendJson(socket, {
        type: 'error',
        code: 'INVALID_MOVE',
        message: 'Illegal chess move',
      });
      return;
    }

    // Add increment to the player who just moved (once clocks are running, or on every move)
    if (room.timeControl.initialTimeMs !== null && room.timeControl.incrementMs > 0) {
      if (playerColor === 'w' && room.whiteTimeMs !== null) {
        room.whiteTimeMs += room.timeControl.incrementMs;
      } else if (playerColor === 'b' && room.blackTimeMs !== null) {
        room.blackTimeMs += room.timeControl.incrementMs;
      }
    }

    room.moves.push(applied.move);
    room.currentFen = applied.fenAfter;
    room.turn = room.turn === 'w' ? 'b' : 'w';
    room.lastClockTickAt = now;
    room.drawOfferFrom = null;

    const pKey = positionKey(applied.fenAfter);
    const occurrences = (room.positionCounts.get(pKey) ?? 0) + 1;
    room.positionCounts.set(pKey, occurrences);

    // Clear or reset first-move auto-abort timer
    if (room.moves.length >= 2) {
      if (room.abortTimer) {
        clearTimeout(room.abortTimer);
        room.abortTimer = null;
      }
    } else {
      this.scheduleFirstMoveAbort(room);
    }

    if (applied.gameOver.isOver && applied.gameOver.result !== '*') {
      await this.finalizeMatch(
        room,
        'finished',
        applied.gameOver.result,
        applied.gameOver.reason ?? 'game_over',
      );
      return;
    }

    if (occurrences >= 3) {
      await this.finalizeMatch(room, 'finished', '1/2-1/2', 'threefold_repetition');
      return;
    }

    room.pgn = exportPgn({
      moves: room.moves,
      startingFen: room.startingFen,
      headers: {
        Event: room.kind === 'ranked' ? 'Chess Review Ranked' : 'Chess Review Casual',
        White: room.white.participant.displayName,
        Black: room.black?.participant.displayName ?? 'Opponent',
        Result: '*',
      },
      result: '*',
    });

    this.scheduleClockTimeout(room);
    await this.persistRoom(room);
    this.broadcastState(room);
  }

  async handleResign(
    socket: RealtimeSocketLike,
    participant: ParticipantIdentity,
    roomCode: string,
  ): Promise<void> {
    const room = await this.ensureRoomLoaded(roomCode);
    if (!room || room.status !== 'in_progress') {
      sendJson(socket, { type: 'error', code: 'MATCH_NOT_ACTIVE', message: 'Match is not active' });
      return;
    }
    const color = this.getParticipantColor(room, participant);
    if (!color) {
      sendJson(socket, { type: 'error', code: 'NOT_A_PLAYER', message: 'Not a match player' });
      return;
    }
    const result: '1-0' | '0-1' = color === 'w' ? '0-1' : '1-0';
    await this.finalizeMatch(room, 'finished', result, 'resignation');
  }

  async handleDrawAction(
    socket: RealtimeSocketLike,
    participant: ParticipantIdentity,
    roomCode: string,
    action: 'offer' | 'accept' | 'decline',
  ): Promise<void> {
    const room = await this.ensureRoomLoaded(roomCode);
    if (!room || room.status !== 'in_progress') {
      sendJson(socket, { type: 'error', code: 'MATCH_NOT_ACTIVE', message: 'Match is not active' });
      return;
    }
    const color = this.getParticipantColor(room, participant);
    if (!color) {
      sendJson(socket, { type: 'error', code: 'NOT_A_PLAYER', message: 'Not a match player' });
      return;
    }

    if (action === 'offer') {
      room.drawOfferFrom = color;
      this.broadcastState(room);
      return;
    }

    if (action === 'decline') {
      if (room.drawOfferFrom && room.drawOfferFrom !== color) {
        room.drawOfferFrom = null;
        this.broadcastState(room);
      }
      return;
    }

    if (action === 'accept') {
      if (!room.drawOfferFrom || room.drawOfferFrom === color) {
        sendJson(socket, {
          type: 'error',
          code: 'NO_DRAW_OFFER',
          message: 'No pending draw offer from opponent',
        });
        return;
      }
      await this.finalizeMatch(room, 'finished', '1/2-1/2', 'draw_agreement');
    }
  }

  async handleRematchAction(
    socket: RealtimeSocketLike,
    participant: ParticipantIdentity,
    roomCode: string,
    action: 'offer' | 'accept',
  ): Promise<void> {
    const room = await this.ensureRoomLoaded(roomCode);
    if (!room || !room.black) {
      sendJson(socket, { type: 'error', code: 'ROOM_NOT_FOUND', message: 'Room not found' });
      return;
    }
    if (room.status !== 'finished' && room.status !== 'abandoned' && room.status !== 'aborted') {
      sendJson(socket, {
        type: 'error',
        code: 'MATCH_STILL_ACTIVE',
        message: 'Cannot rematch while match is active',
      });
      return;
    }
    const color = this.getParticipantColor(room, participant);
    if (!color) {
      sendJson(socket, { type: 'error', code: 'NOT_A_PLAYER', message: 'Not a match player' });
      return;
    }

    if (room.rematchRoomCode) {
      sendJson(socket, {
        type: 'rematch:created',
        roomCode: room.rematchRoomCode,
      });
      return;
    }

    if (action === 'offer') {
      room.rematchOfferFrom = color;
      this.broadcastState(room);
      return;
    }

    if (!room.rematchOfferFrom || room.rematchOfferFrom === color) {
      sendJson(socket, {
        type: 'error',
        code: 'NO_REMATCH_OFFER',
        message: 'No pending rematch offer from opponent',
      });
      return;
    }

    // Create rematch with swapped colors
    const nextRoom = await this.insertNewMatchRecord({
      kind: room.kind,
      timeControl: room.timeControl,
      white: room.black,
      black: room.white,
      status: 'in_progress',
    });

    room.rematchMatchId = nextRoom.id;
    room.rematchRoomCode = nextRoom.roomCode;
    room.rematchOfferFrom = null;
    await this.persistRoom(room);

    // Move connected sockets from old room into new room automatically
    for (const [pKey, socketSet] of Array.from(room.sockets.entries())) {
      const seatParticipant =
        nextRoom.white.key === pKey
          ? nextRoom.white.participant
          : nextRoom.black?.key === pKey
            ? nextRoom.black.participant
            : null;
      if (!seatParticipant) continue;
      for (const s of Array.from(socketSet)) {
        this.attachSocketToRoom(s, nextRoom, seatParticipant);
      }
    }

    this.broadcastRoom(nextRoom, {
      type: 'rematch:created',
      roomCode: nextRoom.roomCode,
      match: this.toSnapshot(nextRoom),
    });
    this.broadcastState(nextRoom);
  }

  handleSocketDisconnect(socket: RealtimeSocketLike): void {
    const participant = this.socketIdentities.get(socket);
    this.socketIdentities.delete(socket);
    this.handleLeaveQueue(socket, participant);

    const joinedCodes = this.socketRooms.get(socket);
    this.socketRooms.delete(socket);
    if (!joinedCodes || !participant) {
      return;
    }

    const key = participantKey(participant);
    for (const code of joinedCodes) {
      const room = this.roomsByCode.get(code);
      if (!room) continue;

      const set = room.sockets.get(key);
      if (set) {
        set.delete(socket);
        if (set.size > 0) {
          continue;
        }
        room.sockets.delete(key);
      }

      if (room.status === 'in_progress' && (room.white.key === key || room.black?.key === key)) {
        this.broadcastRoom(room, {
          type: 'player:disconnected',
          roomCode: room.roomCode,
          playerKey: key,
          graceMs: this.timings.disconnectGraceMs,
        });
        this.broadcastState(room);

        if (!room.disconnectTimers.has(key)) {
          const timer = setTimeout(() => {
            room.disconnectTimers.delete(key);
            if (room.status === 'in_progress') {
              const result: '1-0' | '0-1' = room.white.key === key ? '0-1' : '1-0';
              void this.finalizeMatch(room, 'abandoned', result, 'abandoned');
            }
          }, this.timings.disconnectGraceMs);
          room.disconnectTimers.set(key, timer);
        }
      }
    }
  }
}

export function assertCanCreateOrJoin(participant: ParticipantIdentity | null): ParticipantIdentity {
  if (!participant) {
    throw new ForbiddenError('User or guest token is required', 'AUTH_OR_GUEST_REQUIRED');
  }
  return participant;
}
