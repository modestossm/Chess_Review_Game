import { Chess } from 'chess.js';
import { INITIAL_FEN, detectGameOver, type Color, type MoveRecord } from '@chess/chess-core';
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
import {
  convertUciPvToSan,
  extractTacticalFacts,
  type TacticalFact,
} from './explanations.js';
import { detectOpening, type OpeningInfo } from './openings.js';
import {
  classifyGamePhases,
  computePhaseAccuracies,
  estimateGameRating,
  type GamePhase,
  type PhaseAccuracies,
} from './phases.js';

export interface ReviewedMove {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  bestMoveUci: string | null;
  bestMoveSan?: string | null;
  pvUci?: string[];
  pvSan?: string[];
  secondBestUci?: string | null;
  secondBestWin?: number | null;
  evalBefore: NormalizedScore;
  evalAfter: NormalizedScore;
  winBefore: number;
  winAfter: number;
  winLoss: number;
  accuracy: number;
  category?: MoveCategory;
  phase?: GamePhase;
  tacticalFacts?: TacticalFact[];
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
  multiPv?: number;
  analyzedAt: string;
  accuracyWhite: number;
  accuracyBlack: number;
  opening?: OpeningInfo | null;
  phaseAccuracyWhite?: PhaseAccuracies;
  phaseAccuracyBlack?: PhaseAccuracies;
  estimatedRatingWhite?: number;
  estimatedRatingBlack?: number;
  keyMomentPlies?: number[];
  turningPointPly?: number | null;
  summaryWhite?: CategoryCounts;
  summaryBlack?: CategoryCounts;
  moves: ReviewedMove[];
  evalGraph: EvalPoint[];
  worstMovesAll: ReviewedMove[];
  worstMovesWhite: ReviewedMove[];
  worstMovesBlack: ReviewedMove[];
}

export interface BuildReviewOptions {
  startingFen?: string;
  whiteElo?: number;
  blackElo?: number;
  multiPv?: number;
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
    .filter((m) => m.category !== 'book' && m.winLoss > 0.5)
    .sort((a, b) => b.winLoss - a.winLoss)
    .slice(0, 3);
}

function averageAccuracy(moves: ReviewedMove[]): number {
  const scored = moves.filter((m) => m.category !== 'book');
  if (scored.length === 0) {
    return 100;
  }
  const sum = scored.reduce((acc, m) => acc + m.accuracy, 0);
  return Math.round((sum / scored.length) * 10) / 10;
}

const KEY_MOMENT_CATEGORIES = new Set<MoveCategory>([
  'brilliant',
  'great',
  'miss',
  'mistake',
  'blunder',
]);

/**
 * Builds the Stage 2 full game review from `N` played moves and `N + 1` position evaluations.
 */
export function buildBasicGameReview(
  moves: MoveRecord[],
  positionAnalyses: PositionAnalysis[],
  depth: number,
  options: BuildReviewOptions = {},
): BasicGameReview {
  if (positionAnalyses.length < moves.length + 1) {
    throw new Error(
      `Expected at least ${moves.length + 1} position analyses, got ${positionAnalyses.length}`,
    );
  }

  const startingFen = options.startingFen ?? INITIAL_FEN;
  const { opening, bookPlies } = detectOpening(moves, startingFen);
  const phases = classifyGamePhases(moves, bookPlies);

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
  let turningPointPly: number | null = null;
  let largestSwing = 0;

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

    const topLine =
      beforeAnalysis?.lines.find((line) => line.multipv === 1) ?? beforeAnalysis?.lines[0];
    const bestMoveUci = beforeAnalysis?.bestMove ?? topLine?.bestMove ?? null;
    const rawPv = topLine?.pv && topLine.pv.length > 0 ? topLine.pv : bestMoveUci ? [bestMoveUci] : [];
    const pvUci = rawPv.slice(0, 8);
    const pvSan = convertUciPvToSan(move.fenBefore, pvUci, 8);
    const bestMoveSan = bestMoveUci
      ? (convertUciPvToSan(move.fenBefore, [bestMoveUci], 1)[0] ?? null)
      : null;

    const secondLine = beforeAnalysis?.lines.find((line) => line.multipv === 2);
    const secondBestUci = secondLine?.bestMove ?? secondLine?.pv?.[0] ?? null;
    const secondBestWin = secondLine
      ? Math.round(scoreToMoverWinPercent(secondLine.score, move.color) * 10) / 10
      : null;

    const prevOpponentWinLoss = i > 0 ? (reviewedMoves[i - 1]?.winLoss ?? 0) : 0;
    const isBook = bookPlies.has(move.ply);
    const isSacrifice = isBook ? false : isMaterialSacrifice(move);

    const category = classifyMove({
      winBefore,
      winAfter,
      winLoss,
      playedBestMove: Boolean(bestMoveUci && move.uci === bestMoveUci),
      secondBestWin,
      prevOpponentWinLoss,
      isSacrifice,
      isBook,
      evalBefore,
      evalAfter,
      mover: move.color,
    });

    const afterBestReplyUci =
      afterAnalysis?.bestMove ?? afterAnalysis?.lines[0]?.bestMove ?? null;

    const tacticalFacts = extractTacticalFacts(move, {
      category,
      evalBefore,
      evalAfter,
      bestMoveUci,
      afterBestReplyUci,
      isSacrifice,
      secondBestWin,
      winBefore,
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
      bestMoveSan,
      pvUci,
      pvSan,
      secondBestUci,
      secondBestWin,
      evalBefore,
      evalAfter,
      winBefore: Math.round(winBefore * 10) / 10,
      winAfter: Math.round(winAfter * 10) / 10,
      winLoss,
      accuracy,
      category,
      phase: phases[i] ?? 'middlegame',
      tacticalFacts,
    };

    reviewedMoves.push(reviewed);

    const whiteWinAfter = Math.round(scoreToWhiteWinPercent(evalAfter) * 10) / 10;
    const prevWhiteWin = evalGraph[evalGraph.length - 1]?.whiteWinPercent ?? 50;
    const swing = Math.abs(whiteWinAfter - prevWhiteWin);
    if (swing >= 12 && swing > largestSwing) {
      largestSwing = swing;
      turningPointPly = move.ply;
    }

    evalGraph.push({
      ply: move.ply,
      label: `${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`,
      evalCp: scoreToEvalBarCp(evalAfter),
      whiteWinPercent: whiteWinAfter,
      score: evalAfter,
    });
  }

  const whiteMoves = reviewedMoves.filter((m) => m.color === 'w');
  const blackMoves = reviewedMoves.filter((m) => m.color === 'b');
  const accuracyWhite = averageAccuracy(whiteMoves);
  const accuracyBlack = averageAccuracy(blackMoves);
  const { white: summaryWhite, black: summaryBlack } = computeCategorySummaries(reviewedMoves);

  const keyMomentPlies = reviewedMoves
    .filter((m) => m.category && KEY_MOMENT_CATEGORIES.has(m.category))
    .map((m) => m.ply);

  return {
    depth,
    multiPv: options.multiPv ?? 2,
    analyzedAt: new Date().toISOString(),
    accuracyWhite,
    accuracyBlack,
    opening,
    phaseAccuracyWhite: computePhaseAccuracies(whiteMoves),
    phaseAccuracyBlack: computePhaseAccuracies(blackMoves),
    estimatedRatingWhite: estimateGameRating(accuracyWhite, options.blackElo),
    estimatedRatingBlack: estimateGameRating(accuracyBlack, options.whiteElo),
    keyMomentPlies,
    turningPointPly,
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
    const prevOpponentWinLoss = i > 0 ? (moves[i - 1]?.winLoss ?? 0) : 0;
    const category =
      move.category ??
      classifyMove({
        winBefore: move.winBefore,
        winAfter: move.winAfter,
        winLoss: move.winLoss,
        playedBestMove: Boolean(move.bestMoveUci && move.uci === move.bestMoveUci),
        prevOpponentWinLoss,
        evalBefore: move.evalBefore,
        evalAfter: move.evalAfter,
        mover: move.color,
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
