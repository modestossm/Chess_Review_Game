import { useMemo } from 'react';
import {
  INITIAL_FEN,
  getCapturedPiecesFromMoves,
  type MoveRecord,
  type PieceType,
} from '@chess/chess-core';

export interface DisplayedCaptures {
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
}

export function useDisplayedCaptures(
  moves: MoveRecord[],
  displayPosition: DisplayedCaptures,
  options?: { activePly?: number | null; startingFen?: string },
): DisplayedCaptures {
  const activePly = options?.activePly;
  const startingFen = options?.startingFen ?? INITIAL_FEN;
  const { capturedByWhite, capturedByBlack } = displayPosition;

  return useMemo(() => {
    const shownMoves =
      activePly !== undefined && activePly !== null ? moves.slice(0, activePly) : moves;
    if (shownMoves.length === 0 && startingFen !== INITIAL_FEN) {
      return { capturedByWhite, capturedByBlack };
    }
    return getCapturedPiecesFromMoves(shownMoves);
  }, [activePly, capturedByBlack, capturedByWhite, moves, startingFen]);
}
