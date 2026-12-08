import type { EngineLine, NormalizedScore, SideToMove } from './types.js';

/**
 * Extracts side-to-move ('w' | 'b') from a FEN string.
 */
export function getSideToMoveFromFen(fen: string): SideToMove {
  const parts = fen.trim().split(/\s+/);
  return parts[1] === 'b' ? 'b' : 'w';
}

/**
 * Parses a UCI `info ...` line and normalizes the evaluation to White's perspective.
 * Returns null when the line has no score or no PV moves.
 */
export function parseUciInfoLine(line: string, sideToMove: SideToMove): EngineLine | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('info ')) {
    return null;
  }

  const tokens = trimmed.split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let score: NormalizedScore | null = null;
  let isBound = false;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === 'depth' && tokens[i + 1]) {
      depth = Number(tokens[i + 1]);
      i += 1;
    } else if (token === 'multipv' && tokens[i + 1]) {
      multipv = Number(tokens[i + 1]);
      i += 1;
    } else if (token === 'score' && tokens[i + 1] && tokens[i + 2]) {
      const kind = tokens[i + 1];
      const rawVal = Number(tokens[i + 2]);
      if (!Number.isNaN(rawVal)) {
        const sign = sideToMove === 'b' ? -1 : 1;
        if (kind === 'cp') {
          score = { type: 'cp', value: rawVal * sign };
        } else if (kind === 'mate') {
          score = { type: 'mate', value: rawVal * sign };
        }
      }
      if (tokens[i + 3] === 'upperbound' || tokens[i + 3] === 'lowerbound') {
        isBound = true;
      }
      i += 2;
    } else if (token === 'pv') {
      pv = tokens.slice(i + 1).filter((t) => /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(t));
      break;
    }
  }

  const bestMove = pv[0];
  if (!score || !bestMove) {
    return null;
  }

  return {
    multipv,
    depth,
    score,
    pv,
    bestMove,
    isBound,
  };
}

/**
 * Parses `bestmove <uci>` returning null if `(none)`.
 */
export function parseBestMoveLine(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('bestmove ')) {
    return null;
  }
  const token = trimmed.split(/\s+/)[1];
  if (!token || token === '(none)') {
    return null;
  }
  return token;
}
