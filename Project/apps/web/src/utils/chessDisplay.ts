import { parseUciMove, type MoveRecord, type Square } from '@chess/chess-core';

export interface MovePairRow {
  moveNumber: number;
  white?: MoveRecord;
  black?: MoveRecord;
}

/**
 * Groups a flat ply list into white/black move rows for MoveList and ReviewActionDock.
 */
export function groupMovePairs(moves: MoveRecord[]): MovePairRow[] {
  const rows: MovePairRow[] = [];
  for (const move of moves) {
    const last = rows[rows.length - 1];
    if (move.color === 'w' || !last || last.black) {
      rows.push({
        moveNumber: move.moveNumber,
        white: move.color === 'w' ? move : undefined,
        black: move.color === 'b' ? move : undefined,
      });
    } else {
      last.black = move;
    }
  }
  return rows;
}

export function uciToBoardArrow(
  uci: string | null | undefined,
  color: string,
): { from: Square; to: Square; color: string } | null {
  if (!uci) return null;
  const parsed = parseUciMove(uci);
  if (!parsed) return null;
  return { from: parsed.from, to: parsed.to, color };
}

export function createLocalGameId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `game-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function formatAiError(err: unknown, fallbackMessage: string): string {
  const detail = err instanceof Error ? err.message : '';
  return detail ? `${fallbackMessage} (${detail})` : fallbackMessage;
}

export function resolvePlayerDisplayName(
  profileDisplayName: string | null | undefined,
  accountDisplayName: string | null | undefined,
  fallback: string,
): string {
  return profileDisplayName?.trim() || accountDisplayName?.trim() || fallback;
}
