import type { MoveRecord } from '@chess/chess-core';
import { groupMovePairs } from '../utils/chessDisplay';

interface MoveListProps {
  moves: MoveRecord[];
  activePly: number;
  onSelectPly: (ply: number) => void;
  emptyText: string;
  className?: string;
}

export function MoveList({ moves, activePly, onSelectPly, emptyText, className = '' }: MoveListProps) {
  if (moves.length === 0) {
    return (
      <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 py-2 text-center">
        {emptyText}
      </p>
    );
  }

  const rows = groupMovePairs(moves);

  return (
    <div className={`flex-1 min-h-0 overflow-y-auto pr-1 text-xs sm:text-sm font-mono space-y-0.5 ${className}`}>
      {rows.map((row) => (
        <div key={`${row.moveNumber}-${row.white?.ply ?? row.black?.ply}`} className="grid grid-cols-[2.5rem_1fr_1fr] items-center gap-1">
          <span className="text-xs text-stone-500 dark:text-stone-400 text-right pr-1">
            {row.moveNumber}.
          </span>
          {row.white ? (
            <button
              type="button"
              data-testid={`move-ply-${row.white.ply}`}
              onClick={() => onSelectPly(row.white!.ply)}
              className={`text-left px-2 py-1 rounded transition cursor-pointer ${
                activePly === row.white.ply
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'hover:bg-stone-200 dark:hover:bg-stone-800'
              }`}
            >
              {row.white.san}
            </button>
          ) : (
            <span className="px-2 py-1 text-stone-400">...</span>
          )}
          {row.black ? (
            <button
              type="button"
              data-testid={`move-ply-${row.black.ply}`}
              onClick={() => onSelectPly(row.black!.ply)}
              className={`text-left px-2 py-1 rounded transition cursor-pointer ${
                activePly === row.black.ply
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'hover:bg-stone-200 dark:hover:bg-stone-800'
              }`}
            >
              {row.black.san}
            </button>
          ) : (
            <span />
          )}
        </div>
      ))}
    </div>
  );
}
