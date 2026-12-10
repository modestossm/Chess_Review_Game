import { Chess } from 'chess.js';
import type { Color, MoveRecord, PieceType } from '@chess/chess-core';
import type { NormalizedScore } from '@chess/engine-adapter';

export type MoveCategory =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type CategoryCounts = Record<MoveCategory, number>;

export const MOVE_CATEGORY_ORDER: readonly MoveCategory[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export const CLASSIFICATION_THRESHOLDS = {
  version: '2.0.0',
  bestMaxWinLoss: 0.5,
  excellentMaxWinLoss: 2.0,
  goodMaxWinLoss: 5.0,
  inaccuracyMaxWinLoss: 10.0,
  mistakeMaxWinLoss: 20.0,
  greatSecondBestGap: 12.0,
  punishOpponentWinLoss: 10.0,
  missPunishMinWinLoss: 8.0,
} as const;

const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/**
 * Returns an initialized map of all 10 move classification counts set to 0.
 */
export function createEmptyCategoryCounts(): CategoryCounts {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

/**
 * Detects whether a move places a non-pawn piece into a capturable sacrifice
 * where the opponent can win material immediately on the destination square.
 */
export function isMaterialSacrifice(move: Pick<MoveRecord, 'fenAfter' | 'to' | 'captured'>): boolean {
  try {
    const chessAfter = new Chess(move.fenAfter);
    const movedPiece = chessAfter.get(move.to as Parameters<Chess['get']>[0]);
    if (!movedPiece) return false;

    const movedVal = PIECE_VALUES[movedPiece.type];
    const capturedVal = move.captured ? PIECE_VALUES[move.captured] : 0;
    if (movedVal < 3 || movedVal <= capturedVal) return false;

    const oppCapturesOnDest = chessAfter
      .moves({ verbose: true })
      .filter((candidate) => candidate.to === move.to && Boolean(candidate.captured));

    if (oppCapturesOnDest.length === 0) return false;

    // Capturable by a strictly lower-value piece (e.g. pawn takes minor/rook, minor takes rook/queen)
    if (oppCapturesOnDest.some((candidate) => PIECE_VALUES[candidate.piece] < movedVal)) {
      return true;
    }

    // Or completely undefended against the lowest-value opponent capture
    const cheapestCapture = oppCapturesOnDest.reduce((lowest, candidate) =>
      PIECE_VALUES[candidate.piece] < PIECE_VALUES[lowest.piece] ? candidate : lowest,
    );
    const replyBoard = new Chess(move.fenAfter);
    replyBoard.move({
      from: cheapestCapture.from,
      to: cheapestCapture.to,
      promotion: cheapestCapture.promotion,
    });
    const canRecapture = replyBoard
      .moves({ verbose: true })
      .some((recapture) => recapture.to === move.to);

    return !canRecapture;
  } catch {
    return false;
  }
}

export interface ClassifyMoveParams {
  winBefore: number;
  winAfter: number;
  winLoss: number;
  playedBestMove: boolean;
  secondBestWin?: number | null;
  prevOpponentWinLoss?: number;
  isSacrifice?: boolean;
  isBook?: boolean;
  evalBefore?: NormalizedScore;
  evalAfter?: NormalizedScore;
  mover?: Color;
}

function getMoverMate(score: NormalizedScore | undefined, mover: Color | undefined): number | null {
  if (!score || score.type !== 'mate') {
    return null;
  }
  return mover === 'b' ? -score.value : score.value;
}

/**
 * Classifies a move into one of 10 standard review categories based on opening book membership,
 * forced mate preservation, win% delta, best-move alignment, multi-PV gap, opponent error
 * capitalization, and material sacrifice.
 */
export function classifyMove({
  winBefore,
  winAfter,
  winLoss,
  playedBestMove,
  secondBestWin = null,
  prevOpponentWinLoss = 0,
  isSacrifice = false,
  isBook = false,
  evalBefore,
  evalAfter,
  mover,
}: ClassifyMoveParams): MoveCategory {
  if (isBook) {
    return 'book';
  }

  const isNearBest = playedBestMove || winLoss <= CLASSIFICATION_THRESHOLDS.bestMaxWinLoss;
  const moverMateBefore = getMoverMate(evalBefore, mover);
  const moverMateAfter = getMoverMate(evalAfter, mover);

  // Forced mate preservation & lost mate detection
  if (moverMateBefore !== null && moverMateBefore > 0) {
    if (moverMateAfter !== null && moverMateAfter > 0) {
      return playedBestMove ? 'best' : 'good';
    }
    if ((moverMateAfter === null || moverMateAfter <= 0) && winAfter < 95) {
      return winAfter >= 65 ? 'miss' : 'blunder';
    }
  }

  // Already completely winning or completely lost positions: avoid punishing irrelevant moves
  if (winBefore >= 97 && winAfter >= 96) {
    if (isNearBest) return 'best';
    if (winLoss <= CLASSIFICATION_THRESHOLDS.excellentMaxWinLoss) return 'excellent';
    return 'good';
  }

  const walkedIntoImmediateMate =
    moverMateBefore === null && moverMateAfter !== null && moverMateAfter < 0;
  if (winBefore <= 3 && winAfter <= 3 && !walkedIntoImmediateMate) {
    if (isNearBest) return 'best';
    if (winLoss <= CLASSIFICATION_THRESHOLDS.excellentMaxWinLoss) return 'excellent';
    return 'good';
  }

  if (
    isSacrifice &&
    (playedBestMove || winLoss <= 1.5) &&
    winBefore >= 20 &&
    winBefore <= 95 &&
    winAfter >= 45
  ) {
    return 'brilliant';
  }

  const clearOnlyMove =
    secondBestWin !== null &&
    winBefore - secondBestWin >= CLASSIFICATION_THRESHOLDS.greatSecondBestGap &&
    winBefore < 95 &&
    winAfter >= 45;

  const capitalizedOpponentError =
    prevOpponentWinLoss >= CLASSIFICATION_THRESHOLDS.punishOpponentWinLoss && winAfter >= 50;

  if (isNearBest && (clearOnlyMove || capitalizedOpponentError)) {
    return 'great';
  }

  if (isNearBest) {
    return 'best';
  }

  if (winLoss <= CLASSIFICATION_THRESHOLDS.excellentMaxWinLoss) {
    return 'excellent';
  }

  if (winLoss <= CLASSIFICATION_THRESHOLDS.goodMaxWinLoss) {
    return 'good';
  }

  if (
    prevOpponentWinLoss >= CLASSIFICATION_THRESHOLDS.punishOpponentWinLoss &&
    winLoss >= CLASSIFICATION_THRESHOLDS.missPunishMinWinLoss &&
    winLoss <= CLASSIFICATION_THRESHOLDS.mistakeMaxWinLoss
  ) {
    return 'miss';
  }

  if (winLoss <= CLASSIFICATION_THRESHOLDS.inaccuracyMaxWinLoss) {
    return 'inaccuracy';
  }

  if (winLoss <= CLASSIFICATION_THRESHOLDS.mistakeMaxWinLoss) {
    return 'mistake';
  }

  return 'blunder';
}
