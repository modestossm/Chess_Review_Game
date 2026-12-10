import { Chess } from 'chess.js';
import type { MoveRecord, PieceType } from '@chess/chess-core';
import type { MoveCategory } from './classification.js';

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export interface PhaseAccuracies {
  opening: number | null;
  middlegame: number | null;
  endgame: number | null;
}

const NON_PAWN_MATERIAL_VALUES: Record<PieceType, number> = {
  p: 0,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

function inspectBoardMaterial(fen: string): { nonPawnMaterial: number; queensCount: number } {
  const chess = new Chess(fen);
  let nonPawnMaterial = 0;
  let queensCount = 0;

  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue;
      nonPawnMaterial += NON_PAWN_MATERIAL_VALUES[cell.type];
      if (cell.type === 'q') {
        queensCount += 1;
      }
    }
  }

  return { nonPawnMaterial, queensCount };
}

/**
 * Assigns each move monotonically to `opening`, `middlegame`, or `endgame`
 * based on book membership, ply depth, queen presence, and remaining non-pawn material.
 */
export function classifyGamePhases(
  moves: readonly Pick<MoveRecord, 'ply' | 'fenAfter'>[],
  bookPlies: ReadonlySet<number>,
): GamePhase[] {
  const phases: GamePhase[] = [];
  let current: GamePhase = 'opening';

  for (const move of moves) {
    const { nonPawnMaterial, queensCount } = inspectBoardMaterial(move.fenAfter);

    if (current === 'opening') {
      const stillOpeningBook = bookPlies.has(move.ply);
      if (!stillOpeningBook && (move.ply > 16 || nonPawnMaterial <= 50 || queensCount < 2)) {
        current = 'middlegame';
      }
    }

    if (current !== 'endgame') {
      if (nonPawnMaterial <= 26 || (queensCount === 0 && nonPawnMaterial <= 32)) {
        current = 'endgame';
      }
    }

    phases.push(current);
  }

  return phases;
}

function averagePhase(accuracies: number[]): number | null {
  if (accuracies.length === 0) {
    return null;
  }
  const sum = accuracies.reduce((acc, value) => acc + value, 0);
  return Math.round((sum / accuracies.length) * 10) / 10;
}

/**
 * Computes per-phase accuracy averages for a player, excluding neutral `book` moves.
 */
export function computePhaseAccuracies(
  moves: readonly { accuracy: number; category?: MoveCategory; phase?: GamePhase }[],
): PhaseAccuracies {
  const buckets: Record<GamePhase, number[]> = {
    opening: [],
    middlegame: [],
    endgame: [],
  };

  for (const move of moves) {
    if (move.category === 'book') {
      continue;
    }
    const phase = move.phase ?? 'middlegame';
    buckets[phase].push(move.accuracy);
  }

  return {
    opening: averagePhase(buckets.opening),
    middlegame: averagePhase(buckets.middlegame),
    endgame: averagePhase(buckets.endgame),
  };
}

/**
 * Estimates an approximate performance rating for a single game from average accuracy
 * and optional opponent Elo. Anchored around 1200 when opponent Elo is unavailable.
 */
export function estimateGameRating(accuracy: number, opponentElo?: number): number {
  const base = opponentElo ?? 1200;
  const raw = base + (accuracy - 72) * 18;
  const clamped = Math.min(3200, Math.max(200, raw));
  return Math.round(clamped / 50) * 50;
}
