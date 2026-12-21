import { useEffect, useMemo, useRef } from 'react';
import type { MoveRecord } from '@chess/chess-core';
import { ListOrdered } from 'lucide-react';
import { groupMovePairs } from '../utils/chessDisplay';

interface CompactMoveStripProps {
  moves: MoveRecord[];
  activePly: number;
  statusText: string;
  onSelectPly: (ply: number) => void;
  onOpenFullList?: () => void;
  openListLabel?: string;
}

export function CompactMoveStrip({
  moves,
  activePly,
  statusText,
  onSelectPly,
  onOpenFullList,
  openListLabel,
}: CompactMoveStripProps) {
  const pillRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const pairs = useMemo(() => groupMovePairs(moves), [moves]);

  useEffect(() => {
    if (activePly <= 0) return;
    pillRefs.current.get(activePly)?.scrollIntoView?.({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [activePly]);

  return (
    <div
      data-testid="compact-move-strip"
      className="shrink-0 h-8 w-full flex items-center gap-1.5 rounded-lg border border-line-subtle bg-surface-subtle px-2"
    >
      <div className="flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden flex items-center gap-1">
        {pairs.length === 0 ? (
          <span className="text-xs text-stone-500 dark:text-stone-400 truncate">{statusText}</span>
        ) : (
          pairs.map((pair, idx) => (
            <div key={`${pair.moveNumber}-${idx}`} className="inline-flex items-center gap-0.5 shrink-0">
              <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400 pl-0.5 select-none">
                {pair.moveNumber}.
              </span>
              {pair.white && (
                <button
                  ref={(el) => {
                    if (el) pillRefs.current.set(pair.white!.ply, el);
                    else pillRefs.current.delete(pair.white!.ply);
                  }}
                  type="button"
                  data-testid={`move-ply-${pair.white.ply}`}
                  onClick={() => onSelectPly(pair.white!.ply)}
                  className={`px-1.5 py-0.5 rounded text-xs font-mono font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    activePly === pair.white.ply
                      ? 'bg-emerald-700 dark:bg-emerald-600 text-white'
                      : 'hover:bg-surface-inset text-stone-800 dark:text-stone-100'
                  }`}
                >
                  {pair.white.san}
                </button>
              )}
              {pair.black && (
                <button
                  ref={(el) => {
                    if (el) pillRefs.current.set(pair.black!.ply, el);
                    else pillRefs.current.delete(pair.black!.ply);
                  }}
                  type="button"
                  data-testid={`move-ply-${pair.black.ply}`}
                  onClick={() => onSelectPly(pair.black!.ply)}
                  className={`px-1.5 py-0.5 rounded text-xs font-mono font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    activePly === pair.black.ply
                      ? 'bg-emerald-700 dark:bg-emerald-600 text-white'
                      : 'hover:bg-surface-inset text-stone-800 dark:text-stone-100'
                  }`}
                >
                  {pair.black.san}
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {onOpenFullList && moves.length > 0 && (
        <button
          type="button"
          data-testid="open-play-moves-modal-btn"
          onClick={onOpenFullList}
          title={openListLabel}
          aria-label={openListLabel}
          className="shrink-0 h-6 px-1.5 rounded-md border border-line-strong bg-surface-card hover:bg-surface-inset text-stone-600 dark:text-stone-300 inline-flex items-center gap-1 text-[11px] font-mono tabular-nums transition-colors cursor-pointer"
        >
          <ListOrdered className="w-3 h-3" />
          <span>{moves.length}</span>
        </button>
      )}
    </div>
  );
}
