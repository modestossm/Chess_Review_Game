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
  const accuracyDiff = Number((review.accuracyWhite - review.accuracyBlack).toFixed(1));
  const absAccuracyDiff = Math.abs(accuracyDiff);
  const whiteLeadsAccuracy = accuracyDiff > 0;
  const blackLeadsAccuracy = accuracyDiff < 0;

  return (
    <div
      data-testid={testId}
      className={`rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/90 dark:bg-stone-950/70 text-left ${
        isSidebar
          ? 'h-full flex flex-col px-2.5 py-1.5 gap-1 overflow-y-auto'
          : 'p-3.5 space-y-2.5'
      }`}
    >
        {/* Unified Top Meta Strip */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-0.5 leading-none">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              {t.review.accuracy}
            </span>
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400">
              D{review.depth}
            </span>
          </div>
          {absAccuracyDiff >= 0.1 && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-500 dark:text-stone-400 tabular-nums shrink-0">
              <span
                className={`w-2.5 h-2.5 rounded-sm border shrink-0 ${
                  whiteLeadsAccuracy
                    ? 'bg-stone-100 border-stone-400'
                    : 'bg-stone-800 border-stone-600'
                }`}
              />
              +{absAccuracyDiff.toFixed(1)}%
            </span>
          )}
        </div>

        {/* 2-Column Symmetrical Player Scoreboard */}
        <div className="shrink-0 grid grid-cols-2 gap-2">
          {[
            {
              key: 'white',
              swatchClass: 'bg-stone-100 border-stone-400',
              label: whiteLabel ?? t.review.filterWhite,
              sideName: t.review.filterWhite,
              accuracy: review.accuracyWhite,
              estimatedRating: review.estimatedRatingWhite,
              leads: whiteLeadsAccuracy,
              accuracyTestId: 'accuracy-white-stat',
              ratingTestId: 'estimated-rating-white',
            },
            {
              key: 'black',
              swatchClass: 'bg-stone-800 border-stone-600',
              label: blackLabel ?? t.review.filterBlack,
              sideName: t.review.filterBlack,
              accuracy: review.accuracyBlack,
              estimatedRating: review.estimatedRatingBlack,
              leads: blackLeadsAccuracy,
              accuracyTestId: 'accuracy-black-stat',
              ratingTestId: 'estimated-rating-black',
            },
          ].map((player) => (
            <div
              key={player.key}
              className={`rounded-md bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex flex-col min-w-0 transition-colors ${
                isSidebar ? 'px-2 py-1 gap-0.5' : 'p-2.5 gap-2'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`h-3 w-3 rounded-sm border shrink-0 ${player.swatchClass}`} />
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-100 truncate">
                    {player.label}
                  </span>
                </div>
                {player.estimatedRating !== undefined && (
                  <span
                    data-testid={player.ratingTestId}
                    title={t.review.estimatedRatingTooltip}
                    className="text-[10px] sm:text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 tabular-nums shrink-0 leading-none"
                  >
                    Est. ~{player.estimatedRating}
                  </span>
                )}
              </div>

              <div className="flex items-baseline justify-between gap-1.5">
                <span
                  data-testid={player.accuracyTestId}
                  className={`font-bold font-mono tracking-tight tabular-nums leading-none ${
                    isSidebar ? 'text-base' : 'text-xl'
                  } ${
                    player.leads
                      ? 'text-stone-950 dark:text-stone-50'
                      : 'text-stone-600 dark:text-stone-300'
                  }`}
                >
                  {player.accuracy}%
                </span>
                <span className="text-[11px] text-stone-400 dark:text-stone-500 hidden sm:inline truncate">
                  {player.sideName}
                </span>
              </div>

              <div className="w-full h-1 rounded-full bg-stone-100 dark:bg-stone-950 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    player.leads
                      ? 'bg-stone-700 dark:bg-stone-200'
                      : 'bg-stone-300 dark:bg-stone-600'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, player.accuracy))}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Phase Accuracies (Opening / Middlegame / Endgame) */}
        {hasPhases && (
          <div data-testid="phase-accuracy-row" className="shrink-0 grid grid-cols-3 gap-1.5 sm:gap-2">
            {(['opening', 'middlegame', 'endgame'] as const).map((phase) => {
              const wVal = review.phaseAccuracyWhite?.[phase];
              const bVal = review.phaseAccuracyBlack?.[phase];
              const hasBoth =
                wVal !== null && wVal !== undefined && bVal !== null && bVal !== undefined;
              const diff = hasBoth ? Number((wVal - bVal).toFixed(1)) : null;
              const absDiff = diff !== null ? Math.abs(diff) : 0;
              const whiteLagDrop = hasBoth && wVal < 80 && bVal - wVal >= 8;
              const blackLagDrop = hasBoth && bVal < 80 && wVal - bVal >= 8;
              const hasCriticalDrop = whiteLagDrop || blackLagDrop;
              const whiteWinsPhase = hasBoth && wVal > bVal;
              const blackWinsPhase = hasBoth && bVal > wVal;

              const badgeSwatchClass = hasCriticalDrop
                ? whiteLagDrop
                  ? 'bg-stone-100 border-stone-400'
                  : 'bg-stone-800 border-stone-600'
                : whiteWinsPhase
                  ? 'bg-stone-100 border-stone-400'
                  : 'bg-stone-800 border-stone-600';

              const phaseSides = [
                {
                  key: 'w',
                  val: wVal,
                  swatchClass: 'bg-stone-100 border-stone-400',
                  wins: whiteWinsPhase,
                },
                {
                  key: 'b',
                  val: bVal,
                  swatchClass: 'bg-stone-800 border-stone-600',
                  wins: blackWinsPhase,
                },
              ];

              return (
                <div
                  key={phase}
                  className={`rounded-md bg-white/90 dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800 flex flex-col min-w-0 ${
                    isSidebar ? 'px-2 py-1 gap-1' : 'p-2 sm:p-2.5 gap-1.5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 min-w-0 leading-none">
                    <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 truncate">
                      {t.review.phases[phase]}
                    </span>
                    {diff !== null && absDiff >= 0.1 && (
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-mono font-medium tabular-nums shrink-0 hidden sm:inline-flex ${
                          hasCriticalDrop
                            ? 'text-amber-600/80 dark:text-amber-400/75'
                            : 'text-stone-400 dark:text-stone-500'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-[2px] border shrink-0 ${badgeSwatchClass}`} />
                        {hasCriticalDrop ? `-${absDiff.toFixed(1)}%` : `+${absDiff.toFixed(1)}%`}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-1 text-[11px] font-mono tabular-nums leading-tight">
                      {phaseSides.map((side) => (
                        <span
                          key={side.key}
                          className={`inline-flex items-center gap-1 ${
                            side.wins
                              ? 'font-bold text-stone-900 dark:text-stone-100'
                              : 'font-medium text-stone-500 dark:text-stone-400'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-sm border shrink-0 ${side.swatchClass}`} />
                          {side.val !== null && side.val !== undefined ? `${side.val}%` : '—'}
                        </span>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      {phaseSides.map((side) => (
                        <div
                          key={side.key}
                          className="w-full h-1 rounded-full bg-stone-100 dark:bg-stone-950 overflow-hidden"
                        >
                          <div
                            className={`h-full rounded-full ${
                              side.wins
                                ? 'bg-stone-600 dark:bg-stone-300'
                                : 'bg-stone-300 dark:bg-stone-700'
                            }`}
                            style={{
                              width: `${
                                side.val !== null && side.val !== undefined
                                  ? Math.min(100, Math.max(0, side.val))
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 3-Column Category Breakdown: [White Count] | [Icon + Category] | [Black Count] */}
        <div
          className={`grid grid-cols-[1fr_auto_1fr] gap-x-2 divide-y divide-stone-200/70 dark:divide-stone-800/70 ${
            isSidebar ? 'flex-1 min-h-0 auto-rows-fr' : ''
          }`}
        >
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

            const activePillStyle = {
              backgroundColor: `${visual.hex}20`,
              boxShadow: `inset 0 0 0 1px ${visual.hex}55`,
            };

            return (
              <div
                key={category}
                data-testid={`stat-row-${category}`}
                className={`col-span-3 grid grid-cols-subgrid items-center transition-colors ${
                  isSidebar ? 'py-0.5 text-xs leading-tight' : 'py-1.5 text-xs'
                } ${isRowActive ? 'bg-stone-200/60 dark:bg-white/[0.05] rounded-md' : ''}`}
              >
                {onSelectFilter ? (
                  <button
                    type="button"
                    data-testid={`stat-white-${category}`}
                    disabled={whiteCount === 0}
                    title={whiteCount > 0 ? t.review.filterByCategoryHint : undefined}
                    onClick={() => toggleFilter('w')}
                    style={isWhiteActive ? activePillStyle : undefined}
                    className={`w-full rounded-md px-1.5 py-0.5 text-center font-mono font-bold tabular-nums transition ${
                      whiteCount > 0
                        ? `${visual.textClass} cursor-pointer hover:bg-stone-200/80 dark:hover:bg-white/[0.07]`
                        : 'text-stone-400 dark:text-stone-600 cursor-default'
                    }`}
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
                    style={isAllActive ? activePillStyle : undefined}
                    className={`flex items-center whitespace-nowrap gap-2 rounded-full pl-1 pr-2.5 py-0.5 transition ${
                      totalCount > 0
                        ? 'cursor-pointer hover:bg-stone-200/80 dark:hover:bg-white/[0.07]'
                        : 'opacity-70 cursor-default'
                    }`}
                  >
                    <span
                      data-testid={`stat-icon-${category}`}
                      className={`inline-flex items-center justify-center rounded-full font-extrabold text-white leading-none shrink-0 tracking-tighter ${
                        isSidebar ? 'w-[18px] h-[18px] text-[9px]' : 'w-5 h-5 text-[10px]'
                      } ${visual.bgClass}`}
                    >
                      <CategorySymbol category={category} />
                    </span>
                    <span
                      className={`text-left ${
                        isAllActive
                          ? `font-bold ${visual.textClass}`
                          : 'font-medium text-stone-700 dark:text-stone-200'
                      }`}
                    >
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
                        isSidebar ? 'w-[18px] h-[18px] text-[9px]' : 'w-5 h-5 text-[10px]'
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
                    style={isBlackActive ? activePillStyle : undefined}
                    className={`w-full rounded-md px-1.5 py-0.5 text-center font-mono font-bold tabular-nums transition ${
                      blackCount > 0
                        ? `${visual.textClass} cursor-pointer hover:bg-stone-200/80 dark:hover:bg-white/[0.07]`
                        : 'text-stone-400 dark:text-stone-600 cursor-default'
                    }`}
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
