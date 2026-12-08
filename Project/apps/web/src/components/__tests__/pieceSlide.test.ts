import { describe, expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess/chess-core';
import { computePieceSlides } from '../pieceSlide';

describe('computePieceSlides', () => {
  it('computes slide offset for a normal move and flips properly', () => {
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const normal = computePieceSlides(INITIAL_FEN, afterE4, false, { from: 'e2', to: 'e4' }, 1);
    expect(normal['e4']).toEqual({ deltaCols: 0, deltaRows: 2, id: 1 });

    const flipped = computePieceSlides(INITIAL_FEN, afterE4, true, { from: 'e2', to: 'e4' }, 2);
    expect(flipped['e4']).toEqual({ deltaCols: 0, deltaRows: -2, id: 2 });
  });

  it('animates both king and rook during castling', () => {
    const beforeCastle = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const afterCastle = 'r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1';
    const slides = computePieceSlides(
      beforeCastle,
      afterCastle,
      false,
      { from: 'e1', to: 'g1' },
      3,
    );

    expect(slides['g1']).toEqual({ deltaCols: -2, deltaRows: 0, id: 3 });
    expect(slides['f1']).toEqual({ deltaCols: 2, deltaRows: 0, id: 3 });
  });

  it('animates reverse step in review when stepping backward', () => {
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const backSlides = computePieceSlides(afterE4, INITIAL_FEN, false, null, 4);
    expect(backSlides['e2']).toEqual({ deltaCols: 0, deltaRows: -2, id: 4 });
  });

  it('skips slide animation on full board resets', () => {
    const endFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    expect(computePieceSlides(endFen, INITIAL_FEN, false, null, 5)).toEqual({});
  });
});
