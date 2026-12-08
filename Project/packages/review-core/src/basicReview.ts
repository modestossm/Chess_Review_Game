import { Chess } from 'chess.js';
import { detectGameOver, type Color, type MoveRecord } from '@chess/chess-core';
import type { NormalizedScore, PositionAnalysis } from '@chess/engine-adapter';
import {
  computeMoveAccuracy,
  scoreToEvalBarCp,
  scoreToMoverWinPercent,
  scoreToWhiteWinPercent,
} from './math.js';
import {
  classifyMove,
  createEmptyCategoryCounts,
  isMaterialSacrifice,
  type CategoryCounts,
  type MoveCategory,
} from './classification.js';

export interface ReviewedMove {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  bestMoveUci: string | null;
  evalBefore: NormalizedScore;
  evalAfter: NormalizedScore;
  winBefore: number;
  winAfter: number;
  winLoss: number;
  accuracy: number;
  category?: MoveCategory;
}

export interface EvalPoint {
  ply: number;
  label: string;
  evalCp: number;
  whiteWinPercent: number;
  score: NormalizedScore;
}

export interface BasicGameReview {
  depth: number;
  analyzedAt: string;
  accuracyWhite: number;
  accuracyBlack: number;
  summaryWhite?: CategoryCounts;
  summaryBlack?: CategoryCounts;
  moves: ReviewedMove[];
  evalGraph: EvalPoint[];
  worstMovesAll: ReviewedMove[];
  worstMovesWhite: ReviewedMove[];
  worstMovesBlack: ReviewedMove[];
}

/**
 * Returns an exact terminal score if `fen` is already checkmate or draw, or null otherwise.
 */
export function getTerminalPositionScore(fen: string): NormalizedScore | null {
  const chess = new Chess(fen);
  const gameOver = detectGameOver(chess);
  if (!gameOver.isOver) {
    return null;
  }
  if (gameOver.reason === 'checkmate') {
    return { type: 'mate', value: gameOver.winner === 'w' ? 1 : -1 };
  }
  return { type: 'cp', value: 0 };
}

function getAnalysisScore(analysis: PositionAnalysis | undefined): NormalizedScore {
  return analysis?.lines[0]?.score ?? { type: 'cp', value: 0 };
}

function pickWorstThree(moves: ReviewedMove[]): ReviewedMove[] {
  return [...moves]
    .filter((m) => m.winLoss > 0.5)
    .sort((a, b) => b.winLoss - a.winLoss)
    .slice(0, 3);
}

function averageAccuracy(moves: ReviewedMove[]): number {
  if (moves.length === 0) {
    return 100;
  }
  const sum = moves.reduce((acc, m) => acc + m.accuracy, 0);
  return Math.round((sum / moves.length) * 10) / 10;
}

/**
 * Builds the Stage 1 basic game review from `N` played moves and `N + 1` position evaluations.
 */
export function buildBasicGameReview(
  moves: MoveRecord[],
  positionAnalyses: PositionAnalysis[],
  depth: number,
): BasicGameReview {
  if (positionAnalyses.length < moves.length + 1) {
    throw new Error(
      `Expected at least ${moves.length + 1} position analyses, got ${positionAnalyses.length}`,
    );
  }

  const initialScore = getAnalysisScore(positionAnalyses[0]);
  const evalGraph: EvalPoint[] = [
    {
      ply: 0,
      label: 'Start',
      evalCp: scoreToEvalBarCp(initialScore),
      whiteWinPercent: Math.round(scoreToWhiteWinPercent(initialScore) * 10) / 10,
      score: initialScore,
    },
  ];

  const reviewedMoves: ReviewedMove[] = [];

  for (let i = 0; i < moves.length; i += 1) {
    const move = moves[i]!;
    const beforeAnalysis = positionAnalyses[i];
    const afterAnalysis = positionAnalyses[i + 1];

    const evalBefore = getAnalysisScore(beforeAnalysis);
    const evalAfter = getAnalysisScore(afterAnalysis);

    const winBefore = scoreToMoverWinPercent(evalBefore, move.color);
    const winAfter = scoreToMoverWinPercent(evalAfter, move.color);
    const winLoss = Math.max(0, Math.round((winBefore - winAfter) * 10) / 10);
    const accuracy = computeMoveAccuracy(winBefore, winAfter);

    const bestMoveUci = beforeAnalysis?.bestMove ?? null;
    const secondLine = beforeAnalysis?.lines.find((line) => line.multipv === 2);
    const secondBestWin = secondLine
      ? scoreToMoverWinPercent(secondLine.score, move.color)
      : null;
    const prevOpponentWinLoss = i > 0 ? reviewedMoves[i - 1]?.winLoss ?? 0 : 0;
    const category = classifyMove({
      winBefore,
      winAfter,
      winLoss,
      playedBestMove: Boolean(bestMoveUci && move.uci === bestMoveUci),
      secondBestWin,
      prevOpponentWinLoss,
      isSacrifice: isMaterialSacrifice(move),
    });

    const reviewed: ReviewedMove = {
      ply: move.ply,
      moveNumber: move.moveNumber,
      color: move.color,
      san: move.san,
      uci: move.uci,
      fenBefore: move.fenBefore,
      fenAfter: move.fenAfter,
      bestMoveUci,
      evalBefore,
      evalAfter,
      winBefore: Math.round(winBefore * 10) / 10,
      winAfter: Math.round(winAfter * 10) / 10,
      winLoss,
      accuracy,
      category,
    };

    reviewedMoves.push(reviewed);
    evalGraph.push({
      ply: move.ply,
      label: `${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`,
      evalCp: scoreToEvalBarCp(evalAfter),
      whiteWinPercent: Math.round(scoreToWhiteWinPercent(evalAfter) * 10) / 10,
      score: evalAfter,
    });
  }

  const whiteMoves = reviewedMoves.filter((m) => m.color === 'w');
  const blackMoves = reviewedMoves.filter((m) => m.color === 'b');
  const { white: summaryWhite, black: summaryBlack } = computeCategorySummaries(reviewedMoves);

  return {
    depth,
    analyzedAt: new Date().toISOString(),
    accuracyWhite: averageAccuracy(whiteMoves),
    accuracyBlack: averageAccuracy(blackMoves),
    summaryWhite,
    summaryBlack,
    moves: reviewedMoves,
    evalGraph,
    worstMovesAll: pickWorstThree(reviewedMoves),
    worstMovesWhite: pickWorstThree(whiteMoves),
    worstMovesBlack: pickWorstThree(blackMoves),
  };
}

function computeCategorySummaries(moves: ReviewedMove[]): {
  white: CategoryCounts;
  black: CategoryCounts;
} {
  const white = createEmptyCategoryCounts();
  const black = createEmptyCategoryCounts();

  for (let i = 0; i < moves.length; i += 1) {
    const move = moves[i]!;
    const prevOpponentWinLoss = i > 0 ? moves[i - 1]?.winLoss ?? 0 : 0;
    const category =
      move.category ??
      classifyMove({
        winBefore: move.winBefore,
        winAfter: move.winAfter,
        winLoss: move.winLoss,
        playedBestMove: Boolean(move.bestMoveUci && move.uci === move.bestMoveUci),
        prevOpponentWinLoss,
      });

    if (move.color === 'w') {
      white[category] += 1;
    } else {
      black[category] += 1;
    }
  }

  return { white, black };
}

/**
 * Returns per-side category counts for a review, safely falling back to computing them
 * from reviewed moves when loading legacy reviews stored before classifications were persisted.
 */
export function getReviewCategorySummaries(review: BasicGameReview): {
  white: CategoryCounts;
  black: CategoryCounts;
} {
  if (review.summaryWhite && review.summaryBlack) {
    return {
      white: review.summaryWhite,
      black: review.summaryBlack,
    };
  }
  return computeCategorySummaries(review.moves);
}

export type RetryAttemptOutcome = 'best' | 'better' | 'similar' | 'worse';

export interface RetryAttemptEvaluation {
  outcome: RetryAttemptOutcome;
  attemptWinAfter: number;
  attemptWinLoss: number;
  originalWinAfter: number;
  scoreAfter: NormalizedScore;
}

/**
 * Evaluates a user's retry attempt against the original reviewed move and the engine's best move.
 */
export function evaluateAlternativeAttempt(
  originalMove: ReviewedMove,
  attemptUci: string,
  scoreAfterAttempt: NormalizedScore,
): RetryAttemptEvaluation {
  const attemptWinAfter = Math.round(scoreToMoverWinPercent(scoreAfterAttempt, originalMove.color) * 10) / 10;
  const attemptWinLoss = Math.max(0, Math.round((originalMove.winBefore - attemptWinAfter) * 10) / 10);

  let outcome: RetryAttemptOutcome;
  if (originalMove.bestMoveUci && attemptUci === originalMove.bestMoveUci) {
    outcome = 'best';
  } else if (attemptWinAfter >= originalMove.winAfter + 3) {
    outcome = 'better';
  } else if (attemptWinAfter >= originalMove.winAfter - 2) {
    outcome = 'similar';
  } else {
    outcome = 'worse';
  }

  return {
    outcome,
    attemptWinAfter,
    attemptWinLoss,
    originalWinAfter: originalMove.winAfter,
    scoreAfter: scoreAfterAttempt,
  };
}
