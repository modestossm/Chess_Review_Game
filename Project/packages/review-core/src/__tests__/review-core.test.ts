import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, parsePgnOrFen } from '@chess/chess-core';
import type { PositionAnalysis } from '@chess/engine-adapter';
import {
  buildBasicGameReview,
  evaluateAlternativeAttempt,
  getReviewCategorySummaries,
  getTerminalPositionScore,
} from '../basicReview.js';
import { classifyMove, isMaterialSacrifice } from '../classification.js';
import { computeMoveAccuracy, formatScore, scoreToWhiteWinPercent } from '../math.js';

describe('review-core math', () => {
  it('maps centipawns and mates to expected win percentages', () => {
    expect(scoreToWhiteWinPercent({ type: 'cp', value: 0 })).toBeCloseTo(50, 2);
    expect(scoreToWhiteWinPercent({ type: 'cp', value: 300 })).toBeGreaterThan(74);
    expect(scoreToWhiteWinPercent({ type: 'mate', value: 2 })).toBe(100);
    expect(scoreToWhiteWinPercent({ type: 'mate', value: -3 })).toBe(0);
  });

  it('computes bounded move accuracy and formats scores', () => {
    expect(computeMoveAccuracy(50, 50)).toBe(100);
    expect(computeMoveAccuracy(50, 65)).toBe(100);
    expect(computeMoveAccuracy(65, 20)).toBeLessThan(20);
    expect(formatScore({ type: 'cp', value: 142 })).toBe('+1.4');
    expect(formatScore({ type: 'mate', value: -2 })).toBe('-M2');
  });
});

describe('buildBasicGameReview', () => {
  it('identifies the top 3 worst moves and computes per-side accuracy', () => {
    const parsed = parsePgnOrFen('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 1-0');
    const scores = [
      { type: 'cp' as const, value: 25 },
      { type: 'cp' as const, value: 25 }, // 1. e4 (0 loss)
      { type: 'cp' as const, value: 25 }, // 1... e5 (0 loss)
      { type: 'cp' as const, value: 30 }, // 2. Nf3 (0 loss)
      { type: 'cp' as const, value: 30 }, // 2... Nc6 (0 loss)
      { type: 'cp' as const, value: 30 }, // 3. Bc4 (0 loss)
      { type: 'cp' as const, value: 180 }, // 3... Nd4 (black loses)
      { type: 'cp' as const, value: -20 }, // 4. Nxe5? (white blunders)
      { type: 'cp' as const, value: 400 }, // 4... Qg5?? (black blunders badly)
    ];

    const analyses: PositionAnalysis[] = scores.map((score, index) => ({
      fen: index === 0 ? INITIAL_FEN : parsed.moves[index - 1]!.fenAfter,
      depth: 12,
      bestMove: index === 6 ? 'd2d3' : 'e2e4',
      lines: [{ multipv: 1, depth: 12, score, pv: ['e2e4'], bestMove: 'e2e4' }],
    }));

    const review = buildBasicGameReview(parsed.moves, analyses, 12);
    expect(review.moves).toHaveLength(8);
    expect(review.evalGraph).toHaveLength(9);
    expect(review.worstMovesAll).toHaveLength(3);
    expect(review.worstMovesAll[0]?.san).toBe('Qg5');
    expect(review.worstMovesAll[1]?.san).toBe('Nxe5');
    expect(review.worstMovesAll[2]?.san).toBe('Nd4');

    expect(review.worstMovesWhite[0]?.san).toBe('Nxe5');
    expect(review.worstMovesWhite[0]?.bestMoveUci).toBe('d2d3');
    expect(review.accuracyWhite).toBeLessThan(100);
    expect(review.accuracyBlack).toBeLessThan(review.accuracyWhite);

    const retryBest = evaluateAlternativeAttempt(review.worstMovesWhite[0]!, 'd2d3', {
      type: 'cp',
      value: 190,
    });
    expect(retryBest.outcome).toBe('best');
    expect(review.opening?.eco).toBe('C50');
    expect(review.moves[0]?.category).toBe('book');
    expect(review.worstMovesAll[0]?.category).toBe('blunder');
    expect(review.summaryWhite).toBeDefined();
    expect(review.summaryBlack?.blunder).toBeGreaterThanOrEqual(1);

    const legacyReview = { ...review, summaryWhite: undefined, summaryBlack: undefined };
    const fallbackSummaries = getReviewCategorySummaries(legacyReview);
    expect(fallbackSummaries.black.blunder).toBeGreaterThanOrEqual(1);
  });

  it('classifies brilliant sacrifices, great only-moves, misses, and fallback thresholds', () => {
    expect(
      classifyMove({
        winBefore: 55,
        winAfter: 62,
        winLoss: 0,
        playedBestMove: true,
        isSacrifice: true,
      }),
    ).toBe('brilliant');

    expect(
      classifyMove({
        winBefore: 58,
        winAfter: 58,
        winLoss: 0,
        playedBestMove: true,
        secondBestWin: 38,
      }),
    ).toBe('great');

    expect(
      classifyMove({
        winBefore: 72,
        winAfter: 60,
        winLoss: 12,
        playedBestMove: false,
        prevOpponentWinLoss: 18,
      }),
    ).toBe('miss');

    expect(
      classifyMove({ winBefore: 50, winAfter: 48.5, winLoss: 1.5, playedBestMove: false }),
    ).toBe('excellent');
    expect(
      classifyMove({ winBefore: 50, winAfter: 46, winLoss: 4, playedBestMove: false }),
    ).toBe('good');
    expect(
      classifyMove({ winBefore: 50, winAfter: 42, winLoss: 8, playedBestMove: false }),
    ).toBe('inaccuracy');
    expect(
      classifyMove({ winBefore: 50, winAfter: 35, winLoss: 15, playedBestMove: false }),
    ).toBe('mistake');

    // Classic bishop sacrifice on f7 where king captures cleanly without recapture
    const sacSample = parsePgnOrFen('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Bxf7+');
    const lastMove = sacSample.moves.at(-1)!;
    expect(isMaterialSacrifice(lastMove)).toBe(true);
  });

  it('detects terminal scores directly for checkmate and stalemate', () => {
    expect(
      getTerminalPositionScore('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'),
    ).toEqual({ type: 'mate', value: -1 });
    expect(getTerminalPositionScore('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toEqual({
      type: 'cp',
      value: 0,
    });
    expect(getTerminalPositionScore(INITIAL_FEN)).toBeNull();
  });
});
