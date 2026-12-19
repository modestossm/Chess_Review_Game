import { Chess } from 'chess.js';
import type {
  BoardPiece,
  BoardPositionInfo,
  Color,
  GameOverState,
  LegalMoveTarget,
  MoveRecord,
  ParsedGame,
  PieceType,
  Square,
} from './types.js';

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/**
 * Standard relative chess piece point values (Pawn = 1, Knight = 3, Bishop = 3, Rook = 5, Queen = 9, King = 0 / priceless).
 */
export const CHESS_PIECE_VALUES: Readonly<Record<PieceType, number>> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_DISPLAY_ORDER: readonly PieceType[] = ['q', 'r', 'b', 'n', 'p'];

const STARTING_COUNTS: Record<PieceType, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
  k: 1,
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export type ChessParseErrorCode = 'EMPTY_INPUT' | 'INVALID_FEN' | 'INVALID_PGN';

/** Typed error thrown when parsing FEN or PGN inputs fails. */
export class ChessParseError extends Error {
  public readonly code: ChessParseErrorCode;

  constructor(code: ChessParseErrorCode, message: string) {
    super(message);
    this.name = 'ChessParseError';
    this.code = code;
  }
}

/**
 * Inspects a chess.js instance and returns structured end-of-game information.
 */
export function detectGameOver(chess: Chess): GameOverState {
  if (!chess.isGameOver()) {
    return { isOver: false, result: '*', reason: null, winner: null };
  }

  if (chess.isCheckmate()) {
    const winner: Color = chess.turn() === 'w' ? 'b' : 'w';
    return {
      isOver: true,
      result: winner === 'w' ? '1-0' : '0-1',
      reason: 'checkmate',
      winner,
    };
  }

  if (chess.isStalemate()) {
    return { isOver: true, result: '1/2-1/2', reason: 'stalemate', winner: null };
  }

  if (chess.isInsufficientMaterial()) {
    return { isOver: true, result: '1/2-1/2', reason: 'insufficient_material', winner: null };
  }

  if (chess.isThreefoldRepetition()) {
    return { isOver: true, result: '1/2-1/2', reason: 'threefold_repetition', winner: null };
  }

  const chessWithFifty = chess as Chess & { isDrawByFiftyMoves?: () => boolean };
  const halfmoveClock = Number(chess.fen().split(' ')[4] ?? '0');
  if (chessWithFifty.isDrawByFiftyMoves?.() || halfmoveClock >= 100) {
    return { isOver: true, result: '1/2-1/2', reason: 'fifty_move_rule', winner: null };
  }

  return { isOver: true, result: '1/2-1/2', reason: 'draw_other', winner: null };
}

/**
 * Returns legal target squares for a piece on `square` in the given FEN.
 */
export function getLegalMovesForSquare(fen: string, square: Square): LegalMoveTarget[] {
  const chess = new Chess(fen);
  const verbose = chess.moves({ square, verbose: true });
  return verbose.map((m) => ({
    from: m.from,
    to: m.to,
    san: m.san,
    flags: m.flags,
    isPromotion: Boolean(m.promotion),
    isCapture: m.flags.includes('c') || m.flags.includes('e'),
  }));
}

/**
 * Checks whether moving from `from` to `to` requires selecting a promotion piece.
 */
export function isPromotionMove(fen: string, from: Square, to: Square): boolean {
  const chess = new Chess(fen);
  return chess.moves({ square: from, verbose: true }).some((m) => m.to === to && Boolean(m.promotion));
}

export interface AppliedMoveResult {
  move: MoveRecord;
  fenAfter: string;
  isCheck: boolean;
  gameOver: GameOverState;
}

/**
 * Applies a move (either `{ from, to, promotion? }` or SAN/UCI string) onto `fen`.
 * Returns `null` if the move is illegal.
 */
export function applyMove(
  fen: string,
  move: { from: Square; to: Square; promotion?: PieceType } | string,
  ply = 1,
): AppliedMoveResult | null {
  const chess = new Chess(fen);
  const fullMoveBefore = Number(fen.split(' ')[5] ?? '1');
  try {
    const result = chess.move(move);
    if (!result) {
      return null;
    }
    const fenAfter = chess.fen();
    const record: MoveRecord = {
      ply,
      moveNumber: fullMoveBefore,
      color: result.color,
      san: result.san,
      uci: `${result.from}${result.to}${result.promotion ?? ''}`,
      from: result.from,
      to: result.to,
      promotion: result.promotion,
      captured: result.captured,
      flags: result.flags,
      fenBefore: fen,
      fenAfter,
    };
    return {
      move: record,
      fenAfter,
      isCheck: chess.isCheck(),
      gameOver: detectGameOver(chess),
    };
  } catch {
    return null;
  }
}

export interface ParsedUciMove {
  from: Square;
  to: Square;
  promotion?: PieceType;
}

/**
 * Parses a 4- or 5-character UCI move string (e.g. `e2e4`, `e7e8q`).
 */
export function parseUciMove(uci: string): ParsedUciMove | null {
  const trimmed = uci.trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(trimmed)) {
    return null;
  }
  return {
    from: trimmed.slice(0, 2) as Square,
    to: trimmed.slice(2, 4) as Square,
    promotion: trimmed.length === 5 ? (trimmed[4] as PieceType) : undefined,
  };
}

/**
 * Portuguese-to-English SAN piece-letter mapping (Rei, Dama, Torre, Cavalo, Bispo).
 */
export const PT_PIECE_MAP: Readonly<Record<string, string>> = {
  R: 'K',
  D: 'Q',
  T: 'R',
  C: 'N',
  B: 'B',
};

/**
 * Normalizes a SAN/PT-BR move token by stripping move prefixes/annotations and normalizing castling.
 */
export function normalizeSanToken(rawToken: string): string {
  return rawToken
    .trim()
    .replace(/^\d+\.{1,3}\s*/, '')
    .replace(/[!?]+$/g, '')
    .replace(/^0-0-0$/i, 'O-O-O')
    .replace(/^0-0$/i, 'O-O');
}

/**
 * Applies either standard English SAN or Portuguese SAN (e.g. `Cf3`, `Dh5`) onto `fen`.
 */
export function applySanOrPtMove(
  fen: string,
  rawSan: string,
  ply = 1,
): AppliedMoveResult | null {
  const cleaned = normalizeSanToken(rawSan);
  if (!cleaned) {
    return null;
  }
  const direct = applyMove(fen, cleaned, ply);
  if (direct) {
    return direct;
  }
  const first = cleaned[0];
  if (first && PT_PIECE_MAP[first]) {
    const translated = `${PT_PIECE_MAP[first]}${cleaned.slice(1)}`;
    return applyMove(fen, translated, ply);
  }
  return null;
}

/**
 * Returns the 4-field FEN position key used for threefold repetition tracking.
 */
export function getPositionRepetitionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

/**
 * Formats a standard move label such as `12. Nf3` or `12... Nxd4`.
 */
export function formatMoveLabel(moveNumber: number, color: Color, san: string): string {
  return `${moveNumber}${color === 'w' ? '.' : '...'} ${san}`;
}

/**
 * Applies a UCI move string (e.g. `e2e4`, `e7e8q`) onto `fen`.
 */
export function applyUciMove(fen: string, uci: string, ply = 1): AppliedMoveResult | null {
  const parsed = parseUciMove(uci);
  if (!parsed) {
    return null;
  }
  return applyMove(fen, parsed, ply);
}

/**
 * Builds board matrix, check state, captured pieces, and material balance from a FEN.
 */
export function getBoardPosition(fen: string): BoardPositionInfo {
  const chess = new Chess(fen);
  const rawBoard = chess.board();
  const whiteCounts: Record<PieceType, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  const blackCounts: Record<PieceType, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  let checkedKingSquare: Square | null = null;
  const isCheck = chess.isCheck();
  const turn = chess.turn();

  const board: (BoardPiece | null)[][] = rawBoard.map((row, rowIndex) =>
    row.map((cell, colIndex) => {
      if (!cell) {
        return null;
      }
      const rank = 8 - rowIndex;
      const file = FILES[colIndex] ?? 'a';
      const square = `${file}${rank}` as Square;
      if (cell.color === 'w') {
        whiteCounts[cell.type] += 1;
      } else {
        blackCounts[cell.type] += 1;
      }
      if (isCheck && cell.type === 'k' && cell.color === turn) {
        checkedKingSquare = square;
      }
      return {
        square,
        type: cell.type,
        color: cell.color,
      };
    }),
  );

  const capturedByWhite: PieceType[] = [];
  const capturedByBlack: PieceType[] = [];
  let whiteMaterial = 0;
  let blackMaterial = 0;

  for (const type of PIECE_DISPLAY_ORDER) {
    whiteMaterial += whiteCounts[type] * CHESS_PIECE_VALUES[type];
    blackMaterial += blackCounts[type] * CHESS_PIECE_VALUES[type];

    const missingBlack = Math.max(0, STARTING_COUNTS[type] - blackCounts[type]);
    for (let i = 0; i < missingBlack; i += 1) {
      capturedByWhite.push(type);
    }
    const missingWhite = Math.max(0, STARTING_COUNTS[type] - whiteCounts[type]);
    for (let i = 0; i < missingWhite; i += 1) {
      capturedByBlack.push(type);
    }
  }

  return {
    board,
    turn,
    isCheck,
    checkedKingSquare,
    capturedByWhite,
    capturedByBlack,
    materialDiffWhite: whiteMaterial - blackMaterial,
    gameOver: detectGameOver(chess),
  };
}

/**
 * Computes captured pieces directly from played moves, sorted from highest to lowest value.
 * Accurate even across pawn promotions or custom starting FENs.
 */
export function getCapturedPiecesFromMoves(moves: readonly MoveRecord[]): {
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
} {
  const rankOrder: Record<PieceType, number> = { q: 0, r: 1, b: 2, n: 3, p: 4, k: 5 };
  const capturedByWhite: PieceType[] = [];
  const capturedByBlack: PieceType[] = [];

  for (const move of moves) {
    if (!move.captured) {
      continue;
    }
    if (move.color === 'w') {
      capturedByWhite.push(move.captured);
    } else {
      capturedByBlack.push(move.captured);
    }
  }

  capturedByWhite.sort((a, b) => rankOrder[a] - rankOrder[b]);
  capturedByBlack.sort((a, b) => rankOrder[a] - rankOrder[b]);
  return { capturedByWhite, capturedByBlack };
}

/**
 * Exports a sequence of MoveRecords into a valid PGN string with optional headers.
 */
export function exportPgn(params: {
  moves: MoveRecord[];
  startingFen?: string;
  headers?: Record<string, string>;
  result?: string;
}): string {
  const startFen = params.startingFen ?? INITIAL_FEN;
  const chess = new Chess(startFen);

  for (const [key, value] of Object.entries(params.headers ?? {})) {
    chess.setHeader(key, value);
  }
  if (startFen !== INITIAL_FEN) {
    chess.setHeader('SetUp', '1');
    chess.setHeader('FEN', startFen);
  }

  for (const move of params.moves) {
    chess.move({ from: move.from, to: move.to, promotion: move.promotion });
  }

  if (params.result) {
    chess.setHeader('Result', params.result);
  }

  return chess.pgn();
}

function looksLikeFen(input: string): boolean {
  const trimmed = input.trim();
  if (trimmed.includes('\n') || trimmed.startsWith('[')) {
    return false;
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length < 4 || parts.length > 6) {
    return false;
  }
  const placement = parts[0] ?? '';
  return placement.split('/').length === 8;
}

/**
 * Parses either a FEN string or a PGN game into a complete `ParsedGame` with per-ply FEN snapshots.
 */
export function parsePgnOrFen(rawInput: string): ParsedGame {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new ChessParseError('EMPTY_INPUT', 'Empty PGN or FEN input.');
  }

  if (looksLikeFen(trimmed)) {
    try {
      const chess = new Chess(trimmed);
      const fen = chess.fen();
      return {
        kind: 'fen',
        startingFen: fen,
        finalFen: fen,
        headers: {},
        moves: [],
        gameOver: detectGameOver(chess),
      };
    } catch {
      throw new ChessParseError('INVALID_FEN', 'Invalid FEN string.');
    }
  }

  const loader = new Chess();
  try {
    loader.loadPgn(trimmed);
  } catch {
    throw new ChessParseError('INVALID_PGN', 'Invalid PGN input.');
  }

  const rawHeaders = loader.getHeaders();
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (v !== undefined) {
      headers[k] = String(v);
    }
  }

  const startingFen = headers['FEN'] ?? INITIAL_FEN;
  const replay = new Chess(startingFen);
  const history = loader.history({ verbose: true });
  const moves: MoveRecord[] = [];

  for (let i = 0; i < history.length; i += 1) {
    const item = history[i];
    if (!item) {
      continue;
    }
    const fenBefore = replay.fen();
    const moveNumber = Number(fenBefore.split(' ')[5] ?? '1');
    const played = replay.move({
      from: item.from,
      to: item.to,
      promotion: item.promotion,
    });
    const fenAfter = replay.fen();
    moves.push({
      ply: i + 1,
      moveNumber,
      color: played.color,
      san: played.san,
      uci: `${played.from}${played.to}${played.promotion ?? ''}`,
      from: played.from,
      to: played.to,
      promotion: played.promotion,
      captured: played.captured,
      flags: played.flags,
      fenBefore,
      fenAfter,
    });
  }

  return {
    kind: 'pgn',
    startingFen,
    finalFen: replay.fen(),
    headers,
    moves,
    gameOver: detectGameOver(replay),
  };
}
