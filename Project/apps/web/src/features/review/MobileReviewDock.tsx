import { useEffect, useMemo, useRef } from 'react';
import type { MoveRecord } from '@chess/chess-core';
import type { MoveCategory, ReviewedMove } from '@chess/review-core';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  RotateCcw,
  Sparkles,
  Square as StopIcon,
  Target,
  X,
} from 'lucide-react';
import { CategorySymbol } from '../../components/CategorySymbol';
import { CATEGORY_VISUALS } from '../../components/categoryVisuals';
import type { ReviewCategoryFilter } from '../../components/ReviewStatsCard';
import { useI18n } from '../../i18n/I18nContext';
import { groupMovePairs } from '../../utils/chessDisplay';

interface MobileReviewDockProps {
  moves: MoveRecord[];
  reviewedMoves?: ReviewedMove[];
  activePly: number;
  inRetryMode: boolean;
  isSequencePlaying: boolean;
  canRetry: boolean;
  canShowBest: boolean;
  canGoBackward: boolean;
  canGoForward: boolean;
  hasNextImportant: boolean;
  hasRealHolisticReport: boolean;
  filteredPlies?: number[] | null;
  activeFilter?: ReviewCategoryFilter | null;
  onClearFilter?: () => void;
  onSelectPly: (ply: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onRetry: () => void;
  onToggleBest: () => void;
  onOpenAiTab: () => void;
  onNextImportant: () => void;
}

export function MobileReviewDock({
  moves,
  reviewedMoves,
  activePly,
  inRetryMode,
  isSequencePlaying,
  canRetry,
  canShowBest,
  canGoBackward,
  canGoForward,
  hasNextImportant,
  hasRealHolisticReport,
  filteredPlies = null,
  activeFilter = null,
  onClearFilter,
  onSelectPly,
  onPrev,
  onNext,
  onRetry,
  onToggleBest,
  onOpenAiTab,
  onNextImportant,
}: MobileReviewDockProps) {
  const { t } = useI18n();
  const pillRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  const categoryByPly = useMemo(() => {
    const map = new Map<number, MoveCategory>();
    for (const rm of reviewedMoves ?? []) {
      if (rm.category) map.set(rm.ply, rm.category);
    }
    return map;
  }, [reviewedMoves]);

  const pairs = useMemo(() => groupMovePairs(moves), [moves]);

  const filteredMoves = useMemo(() => {
    if (!filteredPlies) return null;
    const plySet = new Set(filteredPlies);
    return moves.filter((m) => plySet.has(m.ply));
  }, [filteredPlies, moves]);

  useEffect(() => {
    if (activePly <= 0) return;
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
          if (el) pillRefs.current.set(move.ply, el);
          else pillRefs.current.delete(move.ply);
        }}
        type="button"
        data-testid={`strip-ply-${move.ply}`}
        onClick={() => onSelectPly(move.ply)}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-mono font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
          isActive
            ? 'bg-emerald-700 dark:bg-emerald-600 text-white'
            : 'text-stone-700 dark:text-stone-200 hover:bg-surface-inset'
        }`}
      >
        {showBadge && category && visual && (
          <span
            className={`w-4 h-4 rounded-full inline-flex items-center justify-center text-[9px] font-extrabold text-white leading-none shrink-0 ${visual.bgClass}`}
          >
            <CategorySymbol category={category} />
          </span>
        )}
        <span>
          {prefix ? <span className="opacity-70 mr-0.5">{prefix}</span> : null}
          {move.san}
        </span>
      </button>
    );
  };

  const iconBtnClass =
    'flex flex-col items-center justify-center gap-0.5 h-12 px-1.5 rounded-xl text-[10px] font-medium leading-none transition-colors active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer';

  return (
    <div
      data-testid="review-action-dock"
      className="shrink-0 w-full flex flex-col gap-1.5 px-2 pb-2 pt-1 bg-surface-canvas"
    >
      {/* Move strip with inline < and > arrows */}
      <div className="h-9 w-full flex items-center gap-1">
        <button
          type="button"
          data-testid="prev-ply-btn"
          onClick={onPrev}
          disabled={!inRetryMode && !canGoBackward}
          aria-label="Previous move"
          className="shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-surface-inset active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5 stroke-[2.25]" />
        </button>

        <div
          data-testid="review-move-strip"
          className="flex-1 min-w-0 h-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden flex items-center gap-1 px-1"
        >
          {activeFilter && filteredMoves ? (
            <>
              <span
                data-testid="active-category-filter-chip"
                className="sticky left-0 z-10 inline-flex items-center gap-1 pl-1.5 pr-1 py-0.5 rounded-md border border-emerald-600/35 bg-surface-card text-[11px] font-semibold text-stone-800 dark:text-stone-100 whitespace-nowrap shrink-0"
              >
                <span
                  className={`w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-[8px] font-extrabold text-white leading-none shrink-0 ${CATEGORY_VISUALS[activeFilter.category].bgClass}`}
                >
                  <CategorySymbol category={activeFilter.category} />
                </span>
                <span>
                  {t.review.categories[activeFilter.category]} ({filteredMoves.length})
                </span>
                {onClearFilter && (
                  <button
                    type="button"
                    data-testid="clear-category-filter-btn"
                    aria-label={t.review.clearFilter}
                    onClick={onClearFilter}
                    className="ml-0.5 p-0.5 rounded-full hover:bg-surface-inset text-stone-600 dark:text-stone-300 cursor-pointer"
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
            <span className="text-xs text-stone-500 dark:text-stone-400 mx-auto">
              {t.play.noMovesYet}
            </span>
          ) : (
            pairs.map((pair, idx) => (
              <div
                key={`${pair.moveNumber}-${idx}`}
                className="inline-flex items-center gap-0.5 shrink-0"
              >
                <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400 pl-1 select-none">
                  {pair.moveNumber}.
                </span>
                {pair.white && renderMovePill(pair.white)}
                {pair.black && renderMovePill(pair.black)}
              </div>
            ))
          )}
        </div>

        <button
          type="button"
          data-testid="next-ply-btn"
          onClick={onNext}
          disabled={!inRetryMode && !canGoForward}
          aria-label="Next move"
          className="shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-surface-inset active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
        >
          <ChevronRight className="w-5 h-5 stroke-[2.25]" />
        </button>
      </div>

      {/* Bottom action bar (Chess.com mobile rhythm: icon+label tools + prominent Next CTA) */}
      <div className="grid grid-cols-[repeat(4,minmax(44px,auto))_1fr] items-center gap-1">
        <button
          type="button"
          data-testid="coach-retry-btn"
          onClick={onRetry}
          disabled={!canRetry}
          title={t.review.dockRetry}
          className={`${iconBtnClass} ${
            inRetryMode
              ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
              : 'text-stone-600 dark:text-stone-300 hover:bg-surface-inset'
          }`}
        >
          <RotateCcw className="w-[18px] h-[18px] shrink-0" />
          <span className="truncate">{t.review.dockRetryShort}</span>
        </button>

        <button
          type="button"
          data-testid="show-sequence-btn"
          onClick={onToggleBest}
          disabled={!canShowBest}
          title={isSequencePlaying ? t.review.stopSequence : t.review.dockBest}
          className={`${iconBtnClass} ${
            isSequencePlaying
              ? 'bg-rose-600 text-white'
              : 'text-stone-600 dark:text-stone-300 hover:bg-surface-inset'
          }`}
        >
          {isSequencePlaying ? (
            <StopIcon className="w-[18px] h-[18px] shrink-0" />
          ) : (
            <Target className="w-[18px] h-[18px] shrink-0" />
          )}
          <span className="truncate">{t.review.dockBest}</span>
        </button>

        <button
          type="button"
          data-testid="review-tab-ai"
          onClick={onOpenAiTab}
          title={t.review.tabs.aiTitle}
          className={`${iconBtnClass} relative text-stone-600 dark:text-stone-300 hover:bg-surface-inset`}
        >
          <Sparkles className="w-[18px] h-[18px] shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="truncate">{t.review.tabs.ai}</span>
          {hasRealHolisticReport && (
            <span
              data-testid="ai-report-ready-dot"
              className="absolute top-1.5 right-2 w-1.5 h-1.5 rounded-full bg-emerald-500"
            />
          )}
        </button>

        <button
          type="button"
          data-testid="next-key-moment-btn"
          onClick={onNextImportant}
          disabled={!hasNextImportant}
          title={t.review.nextKeyMoment}
          className={`${iconBtnClass} text-stone-600 dark:text-stone-300 hover:bg-surface-inset`}
        >
          <ChevronsRight className="w-[18px] h-[18px] shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="truncate">{t.review.dockKeyShort}</span>
        </button>

        <button
          type="button"
          data-testid="review-helper-next-btn"
          onClick={onNext}
          disabled={!inRetryMode && !canGoForward}
          className="h-12 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold text-sm tracking-tight flex items-center justify-center gap-1 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
        >
          <span className="truncate">{t.review.dockNext}</span>
        </button>
      </div>
    </div>
  );
}
