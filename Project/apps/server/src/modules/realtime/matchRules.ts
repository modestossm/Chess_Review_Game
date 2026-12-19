import {
  applyMove,
  exportPgn,
  getPositionRepetitionKey,
  type Color,
  type PieceType,
  type Square,
} from '@chess/chess-core';
import { participantKey, type ParticipantIdentity } from './guestAuth.js';
import type { ActiveRoom } from './matchRepository.js';

export function buildMatchPgn(
  room: ActiveRoom,
  result: '1-0' | '0-1' | '1/2-1/2' | '*',
): string {
  return exportPgn({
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
}

export function getParticipantColor(
  room: ActiveRoom,
  participant: ParticipantIdentity,
): Color | null {
  const key = participantKey(participant);
  if (room.white.key === key) return 'w';
  if (room.black?.key === key) return 'b';
  return null;
}

export type ApplyRoomMoveOutcome =
  | { kind: 'invalid' }
  | {
      kind: 'game_over';
      result: '1-0' | '0-1' | '1/2-1/2';
      reason: string;
    }
  | { kind: 'continued' };

export function applyValidatedRoomMove(
  room: ActiveRoom,
  payload: { from: string; to: string; promotion?: PieceType },
  now: number,
): ApplyRoomMoveOutcome {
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
    return { kind: 'invalid' };
  }

  room.moves.push(applied.move);
  room.currentFen = applied.fenAfter;
  room.turn = room.turn === 'w' ? 'b' : 'w';
  room.lastClockTickAt = now;
  room.drawOfferFrom = null;

  const pKey = getPositionRepetitionKey(applied.fenAfter);
  const occurrences = (room.positionCounts.get(pKey) ?? 0) + 1;
  room.positionCounts.set(pKey, occurrences);

  if (applied.gameOver.isOver && applied.gameOver.result !== '*') {
    return {
      kind: 'game_over',
      result: applied.gameOver.result,
      reason: applied.gameOver.reason ?? 'game_over',
    };
  }

  if (occurrences >= 3) {
    return {
      kind: 'game_over',
      result: '1/2-1/2',
      reason: 'threefold_repetition',
    };
  }

  return { kind: 'continued' };
}
