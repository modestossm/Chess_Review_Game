import crypto from 'node:crypto';
import type { Color, PieceType } from '@chess/chess-core';
import type { TimeControlSpec } from '@chess/contracts';
import type { ServerDb } from '../../shared/db.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors.js';
import { participantKey, type ParticipantIdentity } from './guestAuth.js';
import {
  applyClockIncrement,
  clearAllRoomTimers,
  computeLiveClocks,
  deductElapsedClockOnMove,
  scheduleClockTimeout,
  scheduleFirstMoveAbort,
} from './matchClock.js';
import {
  DEFAULT_REALTIME_TIMINGS,
  broadcastRoom,
  fetchMatchSnapshotByCode,
  fetchMatchSnapshotById,
  insertRoomRecord,
  loadRoomFromDbByCode,
  persistRoomRecord,
  pruneEndedRooms,
  roomToSnapshot,
  sendJson,
  type ActiveRoom,
  type GamesRealtimeGateway,
  type MatchRatingChangeView,
  type MatchStateSnapshot,
  type MatchStatus,
  type RankingRealtimeGateway,
  type RealtimeSocketLike,
  type RealtimeTimingConfig,
  type SeatInfo,
} from './matchRepository.js';
import { applyValidatedRoomMove, buildMatchPgn, getParticipantColor } from './matchRules.js';
import { MatchmakingQueue } from './matchmakingQueue.js';
import { getTimeControl } from './timeControls.js';

export {
  DEFAULT_REALTIME_TIMINGS,
  type GamesRealtimeGateway,
  type MatchRatingChangeView,
  type MatchStateSnapshot,
  type MatchStatus,
  type RankingRealtimeGateway,
  type RealtimeSocketLike,
  type RealtimeTimingConfig,
};

export class RealtimeRoomManager {
  private readonly roomsByCode = new Map<string, ActiveRoom>();
  private readonly roomsById = new Map<string, ActiveRoom>();
  private readonly matchmaking = new MatchmakingQueue();
  private readonly socketRooms = new Map<RealtimeSocketLike, Set<string>>();
  private readonly socketIdentities = new Map<RealtimeSocketLike, ParticipantIdentity>();
  private readonly timings: RealtimeTimingConfig;

  constructor(
    private readonly db: ServerDb,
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
      clearAllRoomTimers(room);
    }
    this.roomsByCode.clear();
    this.roomsById.clear();
    this.matchmaking.clear();
    this.socketRooms.clear();
    this.socketIdentities.clear();
  }

  private toSnapshot(room: ActiveRoom): MatchStateSnapshot {
    return roomToSnapshot(room, computeLiveClocks(room));
  }

  private broadcastState(room: ActiveRoom): void {
    broadcastRoom(room, {
      type: 'match:state',
      match: this.toSnapshot(room),
    });
  }

  private scheduleAbort(room: ActiveRoom): void {
    scheduleFirstMoveAbort(room, this.timings, (target) => {
      void this.abortMatch(target);
    });
  }

  private scheduleTimeout(room: ActiveRoom): void {
    scheduleClockTimeout(room, (target, color) => {
      void this.handleTimeout(target, color);
    });
  }

  private async abortMatch(room: ActiveRoom): Promise<void> {
    if (room.status !== 'in_progress' || room.moves.length >= 2) {
      return;
    }
    clearAllRoomTimers(room);
    room.status = 'aborted';
    room.result = '*';
    room.terminationReason = 'aborted';
    room.endedAt = new Date();
    await persistRoomRecord(this.db, room);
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
    clearAllRoomTimers(room);
    room.status = finalStatus;
    room.result = result;
    room.terminationReason = terminationReason;
    room.drawOfferFrom = null;
    room.endedAt = new Date();
    room.pgn = buildMatchPgn(room, result);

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

    if (room.kind === 'ranked') {
      room.ratingChanges = await this.rankingGateway.recordRankedMatch({
        matchId: room.id,
        kind: room.kind,
        category: room.timeControl.category,
        whiteUserId,
        blackUserId,
        result,
      });
    }

    await persistRoomRecord(this.db, room);
    this.broadcastState(room);
  }

  private async insertNewMatchRecord(params: {
    kind: 'private' | 'ranked';
    timeControl: TimeControlSpec;
    white: SeatInfo;
    black: SeatInfo | null;
    status: MatchStatus;
  }): Promise<ActiveRoom> {
    pruneEndedRooms(this.roomsByCode, this.roomsById, this.timings.maxActiveRooms);
    const room = await insertRoomRecord(this.db, this.timings, params);
    this.roomsByCode.set(room.roomCode, room);
    this.roomsById.set(room.id, room);

    if (room.status === 'in_progress') {
      this.scheduleAbort(room);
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
    clearAllRoomTimers(room);
    room.status = 'aborted';
    room.result = '*';
    room.terminationReason = 'aborted';
    room.endedAt = new Date();
    await persistRoomRecord(this.db, room);
    this.broadcastState(room);
    this.roomsByCode.delete(room.roomCode);
    this.roomsById.delete(room.id);
  }

  async cancelWaitingRoom(participant: ParticipantIdentity, rawCode: string): Promise<void> {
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

    const room = await loadRoomFromDbByCode(this.db, this.rankingGateway, code);
    if (!room) {
      return null;
    }

    this.roomsByCode.set(room.roomCode, room);
    this.roomsById.set(room.id, room);

    if (room.status === 'in_progress') {
      if (room.moves.length < 2) {
        this.scheduleAbort(room);
      }
      this.scheduleTimeout(room);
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
    await persistRoomRecord(this.db, room);
    this.scheduleAbort(room);
    this.broadcastState(room);

    return this.toSnapshot(room);
  }

  async getRoomSnapshot(rawCode: string): Promise<MatchStateSnapshot> {
    const code = rawCode.trim().toUpperCase();
    const active = this.roomsByCode.get(code);
    if (active) {
      return this.toSnapshot(active);
    }
    return fetchMatchSnapshotByCode(this.db, this.rankingGateway, code);
  }

  async getMatchSnapshotById(matchId: string): Promise<MatchStateSnapshot> {
    const active = this.roomsById.get(matchId);
    if (active) {
      return this.toSnapshot(active);
    }
    return fetchMatchSnapshotById(this.db, this.rankingGateway, matchId);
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

  private attachSocketToRoom(
    socket: RealtimeSocketLike,
    room: ActiveRoom,
    participant: ParticipantIdentity,
  ): void {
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
      broadcastRoom(room, {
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
    if (!isPlayer && room.kind === 'private' && room.status === 'waiting' && room.black === null) {
      await this.joinPrivateRoom(participant, code);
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

    this.handleLeaveQueue(socket, participant);

    const elo = await this.rankingGateway.getRatingForUser(participant.userId, tc.category);
    const key = participantKey(participant);
    const outcome = this.matchmaking.enqueueOrMatch(tc.key, {
      participant,
      key,
      elo,
      socket,
    });

    if (!outcome.matched) {
      sendJson(socket, {
        type: 'queue:waiting',
        timeControlKey: tc.key,
        elo,
        queueSize: outcome.queueSize,
      });
      return;
    }

    const { opponent } = outcome;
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
    this.matchmaking.remove(socket, participant);
    sendJson(socket, { type: 'queue:left' });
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

    const playerColor = getParticipantColor(room, participant);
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

    const now = Date.now();
    if (deductElapsedClockOnMove(room, playerColor, now)) {
      await this.handleTimeout(room, playerColor);
      return;
    }

    const moveOutcome = applyValidatedRoomMove(room, payload, now);
    if (moveOutcome.kind === 'invalid') {
      sendJson(socket, {
        type: 'error',
        code: 'INVALID_MOVE',
        message: 'Illegal chess move',
      });
      return;
    }

    applyClockIncrement(room, playerColor);

    if (room.moves.length >= 2) {
      if (room.abortTimer) {
        clearTimeout(room.abortTimer);
        room.abortTimer = null;
      }
    } else {
      this.scheduleAbort(room);
    }

    if (moveOutcome.kind === 'game_over') {
      await this.finalizeMatch(room, 'finished', moveOutcome.result, moveOutcome.reason);
      return;
    }

    room.pgn = buildMatchPgn(room, '*');
    this.scheduleTimeout(room);
    await persistRoomRecord(this.db, room);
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
    const color = getParticipantColor(room, participant);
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
    const color = getParticipantColor(room, participant);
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
    const color = getParticipantColor(room, participant);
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
    await persistRoomRecord(this.db, room);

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

    broadcastRoom(nextRoom, {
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
        broadcastRoom(room, {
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
