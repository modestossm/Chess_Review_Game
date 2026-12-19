import { describe, expect, it } from 'vitest';
import { applyMove, INITIAL_FEN, type MoveRecord } from '@chess/chess-core';
import type { PositionAnalysis } from '@chess/engine-adapter';
import {
  buildBasicGameReview,
  buildHolisticGameDigest,
  detectEndgameType,
  formatHolisticDigestForPrompt,
  formatReferencesForPrompt,
  matchGameReferences,
} from '../index.js';

function playMoves(sans: string[]): MoveRecord[] {
  let fen = INITIAL_FEN;
  const moves: MoveRecord[] = [];
  for (let i = 0; i < sans.length; i += 1) {
    const applied = applyMove(fen, sans[i]!, i + 1);
    if (!applied) {
      throw new Error(`Illegal move ${sans[i]} at ply ${i + 1}`);
    }
    moves.push(applied.move);
    fen = applied.fenAfter;
  }
  return moves;
}

function makeAnalysis(cpValue: number, bestMove: string | null = null): PositionAnalysis {
  return {
    fen: INITIAL_FEN,
    depth: 10,
    bestMove,
    lines: [
      {
        multipv: 1,
        depth: 10,
        score: { type: 'cp', value: cpValue },
        bestMove: bestMove ?? '',
        pv: bestMove ? [bestMove] : [],
      },
    ],
  };
}

describe('holisticDigest & references', () => {
  it('builds phase segments, opening deviation, decisive moments, and matched references', () => {
    const moves = playMoves([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
      'Bc4',
      'Bc5',
      'c3',
      'Nf6',
      'd4',
      'exd4',
      'O-O',
      'Nxe4',
    ]);

    const analyses: PositionAnalysis[] = [
      makeAnalysis(20, 'e2e4'), // start
      makeAnalysis(25, 'e7e5'), // 1. e4
      makeAnalysis(20, 'g1f3'), // 1... e5
      makeAnalysis(30, 'b8c6'), // 2. Nf3
      makeAnalysis(25, 'f1c4'), // 2... Nc6
      makeAnalysis(25, 'f8c5'), // 3. Bc4
      makeAnalysis(25, 'c2c3'), // 3... Bc5
      makeAnalysis(20, 'g8f6'), // 4. c3
      makeAnalysis(15, 'd2d4'), // 4... Nf6
      makeAnalysis(10, 'e5d4'), // 5. d4 (leaves C53 book)
      makeAnalysis(15, 'e1g1'), // 5... exd4
      makeAnalysis(10, 'f6e4'), // 6. O-O
      makeAnalysis(320, 'f1e1'), // 6... Nxe4 (blunder for Black in test fixture)
    ];

    const review = buildBasicGameReview(moves, analyses, 10);
    const digest = buildHolisticGameDigest(moves, review, {
      whiteName: 'Alice',
      blackName: 'Bob',
      result: '1-0',
      humanColor: 'w',
    });

    expect(digest.opening?.eco).toBe('C53');
    expect(digest.openingDeviation?.deviationPly).toBe(8);
    expect(digest.openingDeviation?.deviationColor).toBe('b');
    expect(digest.kingSafety.whiteCastledSide).toBe('kingside');
    expect(digest.kingSafety.blackCastledSide).toBeNull();
    expect(digest.phases.length).toBeGreaterThanOrEqual(1);
    expect(digest.decisiveMoments.some((m) => m.ply === 12)).toBe(true);
    expect(digest.notablePlies).toContain(12);

    const refs = matchGameReferences(digest);
    expect(refs.openingPlan?.familyNamePt).toContain('Italiana');
    expect(refs.historicalGames.length).toBeGreaterThan(0);

    const digestText = formatHolisticDigestForPrompt(digest, 'pt-BR');
    expect(digestText).toContain('OPENING: C53');
    expect(digestText).toContain('DECISIVE_MOMENTS:');
    expect(digestText).toContain('p12* 6... Nxe4');

    const refsText = formatReferencesForPrompt(refs, 'pt-BR');
    expect(refsText).toContain('VERIFIED_HISTORICAL_GAMES:');
  });

  it('detects rook and opposite-colored bishop endgame archetypes accurately', () => {
    const rookEndgame = detectEndgameType(
      [
        {
          ply: 40,
          fenAfter: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 40',
        },
      ],
      {
        moves: [
          {
            ply: 40,
            moveNumber: 40,
            color: 'w',
            san: 'Rd1',
            uci: 'a1d1',
            fenBefore: '',
            fenAfter: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 40',
            bestMoveUci: null,
            evalBefore: { type: 'cp', value: 0 },
            evalAfter: { type: 'cp', value: 0 },
            winBefore: 50,
            winAfter: 50,
            winLoss: 0,
            accuracy: 100,
            phase: 'endgame',
          },
        ],
      },
    );
    expect(rookEndgame.endgameType).toBe('rook');

    const oppBishops = detectEndgameType(
      [
        {
          ply: 45,
          fenAfter: '6k1/5p1p/4b1p1/8/8/4B1P1/5P1P/6K1 w - - 0 45',
        },
      ],
      {
        moves: [
          {
            ply: 45,
            moveNumber: 45,
            color: 'w',
            san: 'Be3',
            uci: 'd2e3',
            fenBefore: '',
            fenAfter: '6k1/5p1p/4b1p1/8/8/4B1P1/5P1P/6K1 w - - 0 45',
            bestMoveUci: null,
            evalBefore: { type: 'cp', value: 0 },
            evalAfter: { type: 'cp', value: 0 },
            winBefore: 50,
            winAfter: 50,
            winLoss: 0,
            accuracy: 100,
            phase: 'endgame',
          },
        ],
      },
    );
    expect(oppBishops.endgameType).toBe('opposite_colored_bishops');
  });
});
