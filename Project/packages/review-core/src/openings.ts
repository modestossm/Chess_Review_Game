import { INITIAL_FEN, type MoveRecord } from '@chess/chess-core';

export interface OpeningBookEntry {
  eco: string;
  name: string;
  uci: readonly string[];
}

export interface OpeningInfo {
  eco: string;
  name: string;
  movesCount: number;
  uciMoves: string[];
}

import { OPENING_BOOK } from './data/openings.data.js';
export { OPENING_BOOK };

/**
 * Matches played moves from the starting position against the offline ECO opening book.
 * Marks plies sequentially as `book` while the game stays within known theory lines.
 */
export function detectOpening(
  moves: readonly Pick<MoveRecord, 'uci'>[],
  startingFen: string = INITIAL_FEN,
): { opening: OpeningInfo | null; bookPlies: Set<number> } {
  const bookPlies = new Set<number>();
  if (startingFen !== INITIAL_FEN || moves.length === 0) {
    return { opening: null, bookPlies };
  }

  let activeCandidates = [...OPENING_BOOK];
  let deepestExact: OpeningBookEntry | null = null;
  let deepestMatchedLen = 0;

  for (let i = 0; i < moves.length; i += 1) {
    const moveUci = moves[i]!.uci;
    activeCandidates = activeCandidates.filter(
      (entry) => entry.uci.length > i && entry.uci[i] === moveUci,
    );

    if (activeCandidates.length === 0) {
      break;
    }

    const ply = i + 1;
    deepestMatchedLen = ply;
    bookPlies.add(ply);

    const exact = activeCandidates.find((entry) => entry.uci.length === ply);
    if (exact) {
      deepestExact = exact;
    }
  }

  if (deepestMatchedLen === 0) {
    return { opening: null, bookPlies };
  }

  if (deepestExact) {
    return {
      opening: {
        eco: deepestExact.eco,
        name: deepestExact.name,
        movesCount: deepestExact.uci.length,
        uciMoves: [...deepestExact.uci],
      },
      bookPlies,
    };
  }

  const fallback = activeCandidates[0]!;
  return {
    opening: {
      eco: fallback.eco,
      name: fallback.name,
      movesCount: deepestMatchedLen,
      uciMoves: fallback.uci.slice(0, deepestMatchedLen),
    },
    bookPlies,
  };
}
