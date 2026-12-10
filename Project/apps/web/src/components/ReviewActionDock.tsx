import { useEffect, useMemo, useRef } from 'react';
import type { MoveRecord } from '@chess/chess-core';
import type { MoveCategory, ReviewedMove } from '@chess/review-core';
import { ChevronsRight, RotateCcw, Square as StopIcon, Target, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { CategorySymbol } from './CategorySymbol';
import { CATEGORY_VISUALS } from './categoryVisuals';
import type { ReviewCategoryFilter } from './ReviewStatsCard';

interface ReviewActionDockProps {
  moves: MoveRecord[];
  reviewedMoves?: ReviewedMove[];
  activePly: number;
  totalPlies: number;
  inRetryMode: boolean;
  isSequencePlaying: boolean;
  canRetry: boolean;
  canShowBest: boolean;
  hasNextImportant: boolean;
  showActionButtons?: boolean;
  filteredPlies?: number[] | null;
  activeFilter?: ReviewCategoryFilter | null;
  onClearFilter?: () => void;
  canNext?: boolean;
  onSelectPly: (ply: number) => void;
  onRetry: () => void;
  onToggleBest: () => void;
  onNext: () => void;
  onNextImportant: () => void;
}

interface MovePair {
  moveNumber: number;
  white?: MoveRecord;
  black?: MoveRecord;
}

export function ReviewActionDock({
  moves,
  reviewedMoves,
  activePly,
  totalPlies,
  inRetryMode,
  isSequencePlaying,
  canRetry,
  canShowBest,
  hasNextImportant,
  showActionButtons = true,
  filteredPlies = null,
  activeFilter = null,
  onClearFilter,
  canNext,
  onSelectPly,
  onRetry,
  onToggleBest,
  onNext,
  onNextImportant,
}: ReviewActionDockProps) {
  const { t } = useI18n();
  const pillRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  const categoryByPly = useMemo(() => {
    const map = new Map<number, MoveCategory>();
    for (const rm of reviewedMoves ?? []) {
      if (rm.category) {
        map.set(rm.ply, rm.category);
      }
    }
    return map;
  }, [reviewedMoves]);

  const pairs = useMemo(() => {
    const result: MovePair[] = [];
    for (const move of moves) {
      const last = result[result.length - 1];
      if (move.color === 'w' || !last || last.black) {
        result.push({
          moveNumber: move.moveNumber,
          white: move.color === 'w' ? move : undefined,
          black: move.color === 'b' ? move : undefined,
        });
      } else {
        last.black = move;
      }
    }
    return result;
  }, [moves]);

  useEffect(() => {
    if (activePly <= 0) {
      return;
    }
    pillRefs.current.get(activePly)?.scrollIntoView?.({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [activePly]);

  const renderMovePill = (move: MoveRecord, prefix?: string) => {
    const isActive = move.ply === activePly;
    const category = categoryByPly.get(move.ply);
    const showBadge = Boolean(category && category !== 'good' && category !== 'excellent');
    const visual = category ? CATEGORY_VISUALS[category] : null;

    return (
      <button
        key={move.ply}
        ref={(el) => {
          if (el) {
            pillRefs.current.set(move.ply, el);
          } else {
            pillRefs.current.delete(move.ply);
          }
        }}
        type="button"
        data-testid={`strip-ply-${move.ply}`}
        onClick={() => onSelectPly(move.ply)}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-mono font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
          isActive
            ? 'bg-blue-500 text-white shadow-xs'
            : 'bg-stone-200/80 dark:bg-[#2a2926] hover:bg-stone-300 dark:hover:bg-[#35332f] text-stone-800 dark:text-stone-100'
        }`}
      >
        <span>
          {prefix ? <span className="opacity-70 mr-1">{prefix}</span> : null}
          {move.san}
        </span>
        {showBadge && category && visual && (
          <span
            className={`w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-[8px] font-extrabold text-white leading-none shrink-0 ${visual.bgClass}`}
          >
            <CategorySymbol category={category} />
          </span>
        )}
      </button>
    );
  };

  const filteredMoves = useMemo(() => {
    if (!filteredPlies) {
      return null;
    }
    const plySet = new Set(filteredPlies);
    return moves.filter((m) => plySet.has(m.ply));
  }, [filteredPlies, moves]);

  const baseActionBtn =
    'min-w-0 rounded-full h-10 sm:h-8 sm:[@media(min-height:780px)]:h-[46px] flex items-center justify-center gap-1.5 sm:gap-1 sm:[@media(min-height:780px)]:flex-col sm:[@media(min-height:780px)]:gap-0.5 px-3 sm:px-2 text-xs sm:text-[11px] font-semibold leading-none whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer';

  return (
    <div
      data-testid="review-action-dock"
      className="shrink-0 w-full min-w-0 flex flex-col gap-1 [@media(min-height:780px)]:gap-1.5"
    >
      {/* Horizontal scrollable move-pill strip */}
      <div
        data-testid="review-move-strip"
        className="w-full rounded-full border border-stone-300 dark:border-[#302e2a] bg-stone-100/90 dark:bg-[#1a1917] px-2 py-0.5 [@media(min-height:780px)]:py-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden flex items-center gap-1"
      >
        {activeFilter && filteredMoves ? (
          <>
            <span
              data-testid="active-category-filter-chip"
              className="sticky left-0 z-10 inline-flex items-center gap-1 pl-1.5 pr-1 py-0.5 rounded-full border border-emerald-500/45 bg-stone-100 dark:bg-[#23211d] text-[11px] font-semibold text-stone-800 dark:text-stone-100 whitespace-nowrap shrink-0 shadow-xs"
            >
              <span
                className={`w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-[8px] font-extrabold text-white leading-none shrink-0 ${CATEGORY_VISUALS[activeFilter.category].bgClass}`}
              >
                <CategorySymbol category={activeFilter.category} />
              </span>
              {activeFilter.color !== 'all' && (
                <span
                  className={`w-2.5 h-2.5 rounded-xs border shrink-0 ${
                    activeFilter.color === 'w'
                      ? 'bg-stone-100 border-stone-400'
                      : 'bg-stone-800 border-stone-500'
                  }`}
                />
              )}
              <span>
                {t.review.categories[activeFilter.category]} ({filteredMoves.length})
              </span>
              {onClearFilter && (
                <button
                  type="button"
                  data-testid="clear-category-filter-btn"
                  aria-label={t.review.clearFilter}
                  title={t.review.clearFilter}
                  onClick={onClearFilter}
                  className="ml-0.5 p-0.5 rounded-full hover:bg-stone-300 dark:hover:bg-stone-700 text-stone-600 dark:text-stone-300 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </span>
            {filteredMoves.map((move) =>
              renderMovePill(move, `${move.moveNumber}${move.color === 'w' ? '.' : '...'}`),
            )}
          </>
        ) : pairs.length === 0 ? (
          <span className="text-[11px] text-stone-500 dark:text-stone-400 px-2">
            {t.play.noMovesYet}
          </span>
        ) : (
          pairs.map((pair, idx) => (
            <div key={`${pair.moveNumber}-${idx}`} className="inline-flex items-center gap-1 shrink-0">
              <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400 pl-1 pr-0.5 select-none">
                {pair.moveNumber}.
              </span>
              {pair.white && renderMovePill(pair.white)}
              {pair.black && renderMovePill(pair.black)}
            </div>
          ))
        )}
      </div>

      {/* 4-button helper action row (desktop only when showActionButtons is false) */}
      {showActionButtons && (
        <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.1fr)] gap-1.5">
          <button
            type="button"
            data-testid="coach-retry-btn"
            onClick={onRetry}
            disabled={!canRetry}
            className={`${baseActionBtn} border ${
              inRetryMode
                ? 'border-amber-500/70 bg-amber-500/20 text-amber-800 dark:text-amber-200'
                : 'border-stone-300 dark:border-[#383632] bg-white dark:bg-[#262522] text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-[#312f2c]'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.review.dockRetry}</span>
          </button>

          <button
            type="button"
            data-testid="show-sequence-btn"
            onClick={onToggleBest}
            disabled={!canShowBest}
            className={`${baseActionBtn} border ${
              isSequencePlaying
                ? 'border-rose-500 bg-rose-500 text-white'
                : 'border-stone-300 dark:border-[#383632] bg-white dark:bg-[#262522] text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-[#312f2c]'
            }`}
          >
            {isSequencePlaying ? (
              <>
                <StopIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.review.stopSequence}</span>
              </>
            ) : (
              <>
                <Target className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.review.dockBest}</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="review-helper-next-btn"
            onClick={onNext}
            disabled={!inRetryMode && (canNext !== undefined ? !canNext : activePly >= totalPlies)}
            className={`${baseActionBtn} bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs [@media(min-height:780px)]:text-[13px] shadow-xs`}
          >
            <span>{t.review.dockNext}</span>
          </button>

          <button
            type="button"
            data-testid="next-key-moment-btn"
            onClick={onNextImportant}
            disabled={!hasNextImportant}
            title={t.review.nextKeyMoment}
            className={`${baseActionBtn} border border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25`}
          >
            <ChevronsRight className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.review.dockImportant}</span>
          </button>
        </div>
      )}
    </div>
  );
}
