import type { Color } from '@chess/chess-core';
import type { ActiveRoom, RealtimeTimingConfig } from './matchRepository.js';

export function clearAllRoomTimers(room: ActiveRoom): void {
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

export function computeLiveClocks(room: ActiveRoom): {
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

export function deductElapsedClockOnMove(
  room: ActiveRoom,
  playerColor: Color,
  now: number,
): boolean {
  if (
    room.timeControl.initialTimeMs === null ||
    room.moves.length < 1 ||
    room.lastClockTickAt === null
  ) {
    return false;
  }

  const elapsed = Math.max(0, now - room.lastClockTickAt);
  if (playerColor === 'w' && room.whiteTimeMs !== null) {
    room.whiteTimeMs = Math.max(0, room.whiteTimeMs - elapsed);
    return room.whiteTimeMs <= 0;
  }
  if (playerColor === 'b' && room.blackTimeMs !== null) {
    room.blackTimeMs = Math.max(0, room.blackTimeMs - elapsed);
    return room.blackTimeMs <= 0;
  }
  return false;
}

export function applyClockIncrement(room: ActiveRoom, playerColor: Color): void {
  if (room.timeControl.initialTimeMs === null || room.timeControl.incrementMs <= 0) {
    return;
  }
  if (playerColor === 'w' && room.whiteTimeMs !== null) {
    room.whiteTimeMs += room.timeControl.incrementMs;
  } else if (playerColor === 'b' && room.blackTimeMs !== null) {
    room.blackTimeMs += room.timeControl.incrementMs;
  }
}

export function scheduleFirstMoveAbort(
  room: ActiveRoom,
  timings: RealtimeTimingConfig,
  onAbort: (room: ActiveRoom) => void,
): void {
  if (room.abortTimer) {
    clearTimeout(room.abortTimer);
    room.abortTimer = null;
  }
  if (room.status !== 'in_progress' || room.moves.length >= 2) {
    return;
  }
  room.abortTimer = setTimeout(() => {
    onAbort(room);
  }, timings.firstMoveAbortMs);
}

export function scheduleClockTimeout(
  room: ActiveRoom,
  onTimeout: (room: ActiveRoom, timedOutColor: Color) => void,
): void {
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
  const turnAtSchedule = room.turn;
  room.clockTimer = setTimeout(() => {
    onTimeout(room, turnAtSchedule);
  }, Math.max(10, remaining));
}
