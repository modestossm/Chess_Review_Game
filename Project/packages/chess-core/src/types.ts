import type { Square as ChessJsSquare } from 'chess.js';

export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Square = ChessJsSquare;

export interface BoardPiece {
  square: Square;
  type: PieceType;
  color: Color;
}

export interface LegalMoveTarget {
  from: Square;
  to: Square;
  san: string;
  flags: string;
  isPromotion: boolean;
  isCapture: boolean;
}

export interface MoveRecord {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  promotion?: PieceType;
  captured?: PieceType;
  flags: string;
  fenBefore: string;
  fenAfter: string;
}

export type GameOverReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold_repetition'
  | 'fifty_move_rule'
  | 'insufficient_material'
  | 'draw_other';

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export interface GameOverState {
  isOver: boolean;
  result: GameResult;
  reason: GameOverReason | null;
  winner: Color | null;
}

export interface BoardPositionInfo {
  board: (BoardPiece | null)[][];
  turn: Color;
  isCheck: boolean;
  checkedKingSquare: Square | null;
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  materialDiffWhite: number;
  gameOver: GameOverState;
}

export interface ParsedGame {
  kind: 'pgn' | 'fen';
  startingFen: string;
  finalFen: string;
  headers: Record<string, string>;
  moves: MoveRecord[];
  gameOver: GameOverState;
}

export interface ExternalGameSummary {
  id: string;
  source: 'lichess' | 'chesscom';
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result: string;
  date: string;
  speed?: string;
  url: string;
  pgn: string;
}
