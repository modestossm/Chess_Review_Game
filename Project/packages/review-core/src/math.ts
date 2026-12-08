import type { Color } from '@chess/chess-core';
import type { NormalizedScore } from '@chess/engine-adapter';

function clamp(min: number, max: number, value: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Converts a normalized score (White perspective) into White's expected winning percentage [0..100]
 * using the Lichess logistic curve.
 */
export function scoreToWhiteWinPercent(score: NormalizedScore): number {
  if (score.type === 'mate') {
    if (score.value > 0) {
      return 100;
    }
    if (score.value < 0) {
      return 0;
    }
    return 50;
  }

  const clampedCp = clamp(-1500, 1500, score.value);
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clampedCp)) - 1);
}

/**
 * Returns expected winning percentage [0..100] from `mover`'s perspective.
 */
export function scoreToMoverWinPercent(score: NormalizedScore, mover: Color): number {
  const whiteWin = scoreToWhiteWinPercent(score);
  return mover === 'w' ? whiteWin : 100 - whiteWin;
}

/**
 * Computes move accuracy [0..100] from the drop in winning percentage caused by the move.
 */
export function computeMoveAccuracy(winBefore: number, winAfter: number): number {
  const loss = Math.max(0, winBefore - winAfter);
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return clamp(0, 100, Math.round(raw * 10) / 10);
}

/**
 * Converts a normalized score into a centipawn value clamped to [-1000, 1000] for charts/bars.
 */
export function scoreToEvalBarCp(score: NormalizedScore): number {
  if (score.type === 'mate') {
    if (score.value > 0) {
      return 1000;
    }
    if (score.value < 0) {
      return -1000;
    }
    return 0;
  }
  return clamp(-1000, 1000, score.value);
}

/**
 * Formats an engine score cleanly for display (e.g. `+1.4`, `-0.3`, `M3`, `-M2`).
 */
export function formatScore(score: NormalizedScore): string {
  if (score.type === 'mate') {
    if (score.value === 0) {
      return '0.0';
    }
    return score.value > 0 ? `M${score.value}` : `-M${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  if (Math.abs(pawns) < 0.05) {
    return '0.0';
  }
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}
