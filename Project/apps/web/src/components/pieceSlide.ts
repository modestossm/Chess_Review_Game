import { getBoardPosition, type Color, type PieceType, type Square } from '@chess/chess-core';

export interface PieceSlideOffset {
  deltaCols: number;
  deltaRows: number;
  id: number;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function squareToVisualGrid(square: Square, flipped: boolean): { col: number; row: number } {
  const fileIndex = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rankNum = Number(square[1]);
  const baseCol = fileIndex;
  const baseRow = 8 - rankNum;
  return {
    col: flipped ? 7 - baseCol : baseCol,
    row: flipped ? 7 - baseRow : baseRow,
  };
}

export interface PlacedPiece {
  square: Square;
  type: PieceType;
  color: Color;
}

export function getPieceMap(fen: string): Map<Square, PlacedPiece> {
  const pos = getBoardPosition(fen);
  const map = new Map<Square, PlacedPiece>();
  for (const row of pos.board) {
    for (const cell of row) {
      if (cell) {
        map.set(cell.square, { square: cell.square, type: cell.type, color: cell.color });
      }
    }
  }
  return map;
}

function makeOffset(from: Square, to: Square, flipped: boolean, id: number): PieceSlideOffset {
  const fromGrid = squareToVisualGrid(from, flipped);
  const toGrid = squareToVisualGrid(to, flipped);
  return {
    deltaCols: fromGrid.col - toGrid.col,
    deltaRows: fromGrid.row - toGrid.row,
    id,
  };
}

/**
 * Computes per-destination-square slide offsets between `prevFen` and `nextFen`.
 * Handles standard moves, castling (king + rook), promotions, en passant, and reverse review steps.
 */
export function computePieceSlides(
  prevFen: string,
  nextFen: string,
  flipped: boolean,
  lastMove: { from: Square; to: Square } | null,
  seq: number,
): Record<string, PieceSlideOffset> {
  if (prevFen === nextFen) {
    return {};
  }

  let prevMap: Map<Square, PlacedPiece>;
  let nextMap: Map<Square, PlacedPiece>;
  try {
    prevMap = getPieceMap(prevFen);
    nextMap = getPieceMap(nextFen);
  } catch {
    return {};
  }

  const removed: PlacedPiece[] = [];
  const added: PlacedPiece[] = [];

  for (const [sq, prevPiece] of prevMap) {
    const nextPiece = nextMap.get(sq);
    if (!nextPiece || nextPiece.type !== prevPiece.type || nextPiece.color !== prevPiece.color) {
      removed.push(prevPiece);
    }
  }
  for (const [sq, nextPiece] of nextMap) {
    const prevPiece = prevMap.get(sq);
    if (!prevPiece || prevPiece.type !== nextPiece.type || prevPiece.color !== nextPiece.color) {
      added.push(nextPiece);
    }
  }

  // Board reset or unrelated position jump: skip slide animation
  if (added.length === 0 || added.length > 2 || removed.length > 3) {
    return {};
  }

  const slides: Record<string, PieceSlideOffset> = {};
  const matchedRemoved = new Set<Square>();

  // Prefer matching via lastMove when applicable (handles forward moves and promotions cleanly)
  if (lastMove) {
    const movedIntoTarget = added.find((p) => p.square === lastMove.to);
    const leftOrigin = removed.find((p) => p.square === lastMove.from);
    if (movedIntoTarget && leftOrigin && movedIntoTarget.color === leftOrigin.color) {
      slides[movedIntoTarget.square] = makeOffset(leftOrigin.square, movedIntoTarget.square, flipped, seq);
      matchedRemoved.add(leftOrigin.square);
    }
  }

  // Match remaining added pieces (e.g. castling rook, reverse step in review, or moves without lastMove)
  for (const target of added) {
    if (slides[target.square]) {
      continue;
    }
    const exactMatch = removed.find(
      (src) =>
        !matchedRemoved.has(src.square) &&
        src.color === target.color &&
        src.type === target.type,
    );
    const sameColorFallback =
      exactMatch ??
      removed.find((src) => !matchedRemoved.has(src.square) && src.color === target.color);

    if (sameColorFallback) {
      slides[target.square] = makeOffset(sameColorFallback.square, target.square, flipped, seq);
      matchedRemoved.add(sameColorFallback.square);
    }
  }

  return slides;
}
