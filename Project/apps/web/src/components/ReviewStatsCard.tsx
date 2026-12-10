import {
  getReviewCategorySummaries,
  MOVE_CATEGORY_ORDER,
  type BasicGameReview,
  type MoveCategory,
} from '@chess/review-core';
import { useI18n } from '../i18n/I18nContext';
import { CategorySymbol } from './CategorySymbol';
import { CATEGORY_VISUALS } from './categoryVisuals';

export function MoveCategoryBadge({
  category,
  showLabel = true,
  compact = false,
  truncateLabel = false,
}: {
  category: MoveCategory;
  showLabel?: boolean;
  compact?: boolean;
  truncateLabel?: boolean;
}) {
  const { t } = useI18n();
  const visual = CATEGORY_VISUALS[category];
  const label = t.review.categories[category];

  return (
    <span
      className={`inline-flex items-center ${
        truncateLabel ? 'gap-1 sm:gap-1.5 min-w-0 max-w-full overflow-hidden' : 'gap-1.5'
      }`}
      title={label}
    >
      <span
        className={`inline-flex items-center justify-center rounded-full font-extrabold text-white leading-none shrink-0 tracking-tighter ${visual.bgClass} ${
          compact ? 'w-[18px] h-[18px] text-[9px]' : 'w-5 h-5 text-[10px]'
        }`}
      >
        <CategorySymbol category={category} />
      </span>
      {showLabel && (
        <span
          className={`${
            compact ? (truncateLabel ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-[13px]') : 'text-xs'
          } font-semibold whitespace-nowrap ${truncateLabel ? 'truncate min-w-0' : ''} ${visual.textClass}`}
        >
          {label}
        </span>
      )}
    </span>
  );
}

export interface ReviewCategoryFilter {
  category: MoveCategory;
  color: 'all' | 'w' | 'b';
}

interface ReviewStatsCardProps {
  review: BasicGameReview;
  variant?: 'modal' | 'sidebar';
  compact?: boolean;
  whiteLabel?: string;
  blackLabel?: string;
  testId?: string;
  activeFilter?: ReviewCategoryFilter | null;
  onSelectFilter?: (filter: ReviewCategoryFilter | null) => void;
}

export function ReviewStatsCard({
  review,
  variant,
  compact = false,
  whiteLabel,
  blackLabel,
  testId = 'review-stats-card',
  activeFilter = null,
  onSelectFilter,
}: ReviewStatsCardProps) {
  const { t } = useI18n();
  const resolvedVariant = variant ?? (compact ? 'sidebar' : 'modal');
  const isSidebar = resolvedVariant === 'sidebar';

  const { white, black } = getReviewCategorySummaries(review);
  const hasPhases = Boolean(review.phaseAccuracyWhite && review.phaseAccuracyBlack);

  return (
    <div
      data-testid={testId}
      className={`rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/90 dark:bg-stone-950/70 text-left ${
        isSidebar ? 'px-2 py-1.5 space-y-1' : 'p-3.5 space-y-2.5'
      }`}
    >
        {/* 3-Column Player Accuracy Header */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div
            className={`rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex flex-col justify-center min-w-0 ${
              isSidebar ? 'px-2 py-0.5' : 'px-2.5 py-2'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="h-3 w-3 rounded-sm bg-stone-100 border border-stone-400 shrink-0" />
                <span
                  className={`font-medium text-stone-700 dark:text-stone-200 truncate ${
                    isSidebar ? 'text-xs' : 'text-[11px]'
                  }`}
                >
                  {whiteLabel ?? t.review.filterWhite}
                </span>
              </div>
              <span
                data-testid="accuracy-white-stat"
                className="font-bold font-mono text-stone-900 dark:text-stone-50 shrink-0 text-sm"
              >
                {review.accuracyWhite}%
              </span>
            </div>
            {review.estimatedRatingWhite !== undefined && (
              <div
                data-testid="estimated-rating-white"
                title={t.review.estimatedRatingTooltip}
                className={`flex items-center justify-between text-stone-500 dark:text-stone-400 ${
                  isSidebar ? 'text-[11px] leading-tight' : 'mt-0.5 text-[10px]'
                }`}
              >
                <span>{t.review.estimatedRating}</span>
                <span className="font-mono font-semibold text-stone-700 dark:text-stone-300">
                  ~{review.estimatedRatingWhite}
                </span>
              </div>
            )}
          </div>

          <div className="text-center px-1 shrink-0">
            <p
              className={`font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 leading-tight ${
                isSidebar ? 'text-[11px]' : 'text-[10px]'
              }`}
            >
              {t.review.accuracy}
            </p>
            <p
              className={`font-mono text-stone-400 leading-tight ${
                isSidebar ? 'text-[11px]' : 'text-[10px]'
              }`}
            >
              D{review.depth}
            </p>
          </div>

          <div
            className={`rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex flex-col justify-center min-w-0 ${
              isSidebar ? 'px-2 py-0.5' : 'px-2.5 py-2'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <span
                data-testid="accuracy-black-stat"
                className="font-bold font-mono text-stone-900 dark:text-stone-50 shrink-0 text-sm"
              >
                {review.accuracyBlack}%
              </span>
              <div className="flex items-center gap-1.5 min-w-0 justify-end">
                <span
                  className={`font-medium text-stone-700 dark:text-stone-200 truncate ${
                    isSidebar ? 'text-xs' : 'text-[11px]'
                  }`}
                >
                  {blackLabel ?? t.review.filterBlack}
                </span>
                <span className="h-3 w-3 rounded-sm bg-stone-800 border border-stone-600 shrink-0" />
              </div>
            </div>
            {review.estimatedRatingBlack !== undefined && (
              <div
                data-testid="estimated-rating-black"
                title={t.review.estimatedRatingTooltip}
                className={`flex items-center justify-between text-stone-500 dark:text-stone-400 ${
                  isSidebar ? 'text-[11px] leading-tight' : 'mt-0.5 text-[10px]'
                }`}
              >
                <span className="font-mono font-semibold text-stone-700 dark:text-stone-300">
                  ~{review.estimatedRatingBlack}
                </span>
                <span>{t.review.estimatedRating}</span>
              </div>
            )}
          </div>
        </div>

        {/* Phase Accuracies (Opening / Middlegame / Endgame) */}
        {hasPhases && (
          <div
            data-testid="phase-accuracy-row"
            className={`grid grid-cols-3 gap-1.5 text-center ${
              isSidebar ? 'text-[11px]' : 'text-[10px]'
            }`}
          >
            {(['opening', 'middlegame', 'endgame'] as const).map((phase) => {
              const wVal = review.phaseAccuracyWhite?.[phase];
              const bVal = review.phaseAccuracyBlack?.[phase];
              return (
                <div
                  key={phase}
                  className={`rounded-md bg-white/80 dark:bg-stone-900/80 border border-stone-200 dark:border-stone-800 ${
                    isSidebar
                      ? 'px-1.5 py-0.5 flex items-center justify-between gap-1 text-[10px] leading-tight'
                      : 'px-1.5 py-1'
                  }`}
                >
                  <div className="font-semibold text-stone-500 dark:text-stone-400 truncate">
                    {t.review.phases[phase]}
                  </div>
                  <div className="font-mono font-bold text-stone-800 dark:text-stone-200 shrink-0">
                    {wVal !== null && wVal !== undefined ? `${wVal}%` : '—'}
                    <span className="text-stone-400 mx-0.5">/</span>
                    {bVal !== null && bVal !== undefined ? `${bVal}%` : '—'}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 3-Column Category Breakdown: [White Count] | [Icon + Category] | [Black Count] */}
        <div className="grid grid-cols-[1fr_auto_1fr] gap-x-2 divide-y divide-stone-200/70 dark:divide-stone-800/70">
          {MOVE_CATEGORY_ORDER.map((category) => {
            const visual = CATEGORY_VISUALS[category];
            const whiteCount = white[category];
            const blackCount = black[category];
            const totalCount = whiteCount + blackCount;
            const isRowActive = activeFilter?.category === category;
            const isWhiteActive = isRowActive && activeFilter?.color === 'w';
            const isAllActive = isRowActive && activeFilter?.color === 'all';
            const isBlackActive = isRowActive && activeFilter?.color === 'b';

            const toggleFilter = (color: 'all' | 'w' | 'b') => {
              if (!onSelectFilter) return;
              if (activeFilter?.category === category && activeFilter.color === color) {
                onSelectFilter(null);
              } else {
                onSelectFilter({ category, color });
              }
            };

            return (
              <div
                key={category}
                data-testid={`stat-row-${category}`}
                className={`col-span-3 grid grid-cols-subgrid items-center transition-colors ${
                  isSidebar ? 'py-[1px] text-[11px] leading-tight' : 'py-1.5 text-xs'
                } ${isRowActive ? 'bg-stone-200/65 dark:bg-stone-800/65 rounded' : ''}`}
              >
                {onSelectFilter ? (
                  <button
                    type="button"
                    data-testid={`stat-white-${category}`}
                    disabled={whiteCount === 0}
                    title={whiteCount > 0 ? t.review.filterByCategoryHint : undefined}
                    onClick={() => toggleFilter('w')}
                    className={`w-full rounded px-1 text-center font-mono font-bold tabular-nums transition ${
                      whiteCount > 0
                        ? `${visual.textClass} cursor-pointer hover:bg-stone-200/80 dark:hover:bg-stone-700/60`
                        : 'text-stone-400 dark:text-stone-600 cursor-default'
                    } ${isWhiteActive ? 'ring-1 ring-emerald-500/80 bg-emerald-500/15' : ''}`}
                  >
                    {whiteCount}
                  </button>
                ) : (
                  <span
                    data-testid={`stat-white-${category}`}
                    className={`text-center font-mono font-bold tabular-nums ${
                      whiteCount > 0 ? visual.textClass : 'text-stone-400 dark:text-stone-600'
                    }`}
                  >
                    {whiteCount}
                  </span>
                )}

                {onSelectFilter ? (
                  <button
                    type="button"
                    data-testid={`stat-category-${category}`}
                    disabled={totalCount === 0}
                    title={totalCount > 0 ? t.review.filterByCategoryHint : undefined}
                    onClick={() => toggleFilter('all')}
                    className={`flex items-center whitespace-nowrap gap-2 rounded px-1.5 transition ${
                      totalCount > 0
                        ? 'cursor-pointer hover:bg-stone-200/80 dark:hover:bg-stone-700/60'
                        : 'opacity-70 cursor-default'
                    } ${isAllActive ? 'ring-1 ring-emerald-500/80 bg-emerald-500/15' : ''}`}
                  >
                    <span
                      data-testid={`stat-icon-${category}`}
                      className={`inline-flex items-center justify-center rounded-full font-extrabold text-white leading-none shrink-0 tracking-tighter ${
                        isSidebar ? 'w-4 h-4 text-[9px]' : 'w-5 h-5 text-[10px]'
                      } ${visual.bgClass}`}
                    >
                      <CategorySymbol category={category} />
                    </span>
                    <span className="font-medium text-stone-700 dark:text-stone-200 text-left">
                      {t.review.categories[category]}
                    </span>
                  </button>
                ) : (
                  <div
                    data-testid={`stat-category-${category}`}
                    className="flex items-center whitespace-nowrap gap-2"
                  >
                    <span
                      data-testid={`stat-icon-${category}`}
                      className={`inline-flex items-center justify-center rounded-full font-extrabold text-white leading-none shrink-0 tracking-tighter ${
                        isSidebar ? 'w-4 h-4 text-[9px]' : 'w-5 h-5 text-[10px]'
                      } ${visual.bgClass}`}
                    >
                      <CategorySymbol category={category} />
                    </span>
                    <span className="font-medium text-stone-700 dark:text-stone-200 text-left">
                      {t.review.categories[category]}
                    </span>
                  </div>
                )}

                {onSelectFilter ? (
                  <button
                    type="button"
                    data-testid={`stat-black-${category}`}
                    disabled={blackCount === 0}
                    title={blackCount > 0 ? t.review.filterByCategoryHint : undefined}
                    onClick={() => toggleFilter('b')}
                    className={`w-full rounded px-1 text-center font-mono font-bold tabular-nums transition ${
                      blackCount > 0
                        ? `${visual.textClass} cursor-pointer hover:bg-stone-200/80 dark:hover:bg-stone-700/60`
                        : 'text-stone-400 dark:text-stone-600 cursor-default'
                    } ${isBlackActive ? 'ring-1 ring-emerald-500/80 bg-emerald-500/15' : ''}`}
                  >
                    {blackCount}
                  </button>
                ) : (
                  <span
                    data-testid={`stat-black-${category}`}
                    className={`text-center font-mono font-bold tabular-nums ${
                      blackCount > 0 ? visual.textClass : 'text-stone-400 dark:text-stone-600'
                    }`}
                  >
                    {blackCount}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
  );
}
