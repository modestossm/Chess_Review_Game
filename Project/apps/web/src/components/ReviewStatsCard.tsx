import {
  getReviewCategorySummaries,
  MOVE_CATEGORY_ORDER,
  type BasicGameReview,
  type MoveCategory,
} from '@chess/review-core';
import { useI18n } from '../i18n/I18nContext';

interface CategoryVisual {
  symbol: string;
  bgClass: string;
  textClass: string;
}

const CATEGORY_VISUALS: Record<MoveCategory, CategoryVisual> = {
  brilliant: {
    symbol: '!!',
    bgClass: 'bg-[#1baca6]',
    textClass: 'text-[#1baca6]',
  },
  great: {
    symbol: '!',
    bgClass: 'bg-[#5c8bb0]',
    textClass: 'text-[#5c8bb0]',
  },
  best: {
    symbol: '★',
    bgClass: 'bg-[#96bc4b]',
    textClass: 'text-[#96bc4b]',
  },
  excellent: {
    symbol: '✓',
    bgClass: 'bg-[#81b64c]',
    textClass: 'text-[#81b64c]',
  },
  good: {
    symbol: '•',
    bgClass: 'bg-[#95af8a]',
    textClass: 'text-[#95af8a]',
  },
  book: {
    symbol: 'B',
    bgClass: 'bg-[#a88865]',
    textClass: 'text-[#a88865]',
  },
  inaccuracy: {
    symbol: '?!',
    bgClass: 'bg-[#f7c045]',
    textClass: 'text-[#f7c045]',
  },
  mistake: {
    symbol: '?',
    bgClass: 'bg-[#e6912c]',
    textClass: 'text-[#e6912c]',
  },
  miss: {
    symbol: '✕',
    bgClass: 'bg-[#ee6b5b]',
    textClass: 'text-[#ee6b5b]',
  },
  blunder: {
    symbol: '??',
    bgClass: 'bg-[#ca3431]',
    textClass: 'text-[#ca3431]',
  },
};

export function MoveCategoryBadge({
  category,
  showLabel = true,
  compact = false,
}: {
  category: MoveCategory;
  showLabel?: boolean;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const visual = CATEGORY_VISUALS[category];
  const label = t.review.categories[category];

  return (
    <span className="inline-flex items-center gap-1.5" title={label}>
      <span
        className={`inline-flex items-center justify-center rounded-full font-extrabold text-white leading-none shrink-0 tracking-tighter ${visual.bgClass} ${
          compact ? 'w-4 h-4 text-[9px]' : 'w-5 h-5 text-[10px]'
        }`}
      >
        {visual.symbol}
      </span>
      {showLabel && <span className={`text-xs font-semibold ${visual.textClass}`}>{label}</span>}
    </span>
  );
}

interface ReviewStatsCardProps {
  review: BasicGameReview;
  variant?: 'modal' | 'sidebar';
  compact?: boolean;
  whiteLabel?: string;
  blackLabel?: string;
}

export function ReviewStatsCard({
  review,
  variant,
  compact = false,
  whiteLabel,
  blackLabel,
}: ReviewStatsCardProps) {
  const { t } = useI18n();
  const resolvedVariant = variant ?? (compact ? 'sidebar' : 'modal');
  const isSidebar = resolvedVariant === 'sidebar';
  const { white, black } = getReviewCategorySummaries(review);

  return (
    <div
      data-testid="review-stats-card"
      className={`rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/90 dark:bg-stone-950/70 text-left ${
        isSidebar ? 'p-2.5 space-y-1.5' : 'p-3.5 space-y-2.5'
      }`}
    >
      {/* 3-Column Player Accuracy Header */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div
          className={`rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex items-center justify-between gap-1.5 min-w-0 ${
            isSidebar ? 'px-2 py-1' : 'px-2.5 py-2'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="h-3 w-3 rounded-sm bg-stone-100 border border-stone-400 shrink-0" />
            <span className="text-[11px] font-medium text-stone-700 dark:text-stone-200 truncate">
              {whiteLabel ?? t.review.filterWhite}
            </span>
          </div>
          <span
            data-testid="accuracy-white-stat"
            className={`font-bold font-mono text-stone-900 dark:text-stone-50 shrink-0 ${
              isSidebar ? 'text-xs' : 'text-sm'
            }`}
          >
            {review.accuracyWhite}%
          </span>
        </div>

        <div className="text-center px-1 shrink-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 leading-tight">
            {t.review.accuracy}
          </p>
          <p className="text-[10px] font-mono text-stone-400 leading-tight">D{review.depth}</p>
        </div>

        <div
          className={`rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex items-center justify-between gap-1.5 min-w-0 ${
            isSidebar ? 'px-2 py-1' : 'px-2.5 py-2'
          }`}
        >
          <span
            data-testid="accuracy-black-stat"
            className={`font-bold font-mono text-stone-900 dark:text-stone-50 shrink-0 ${
              isSidebar ? 'text-xs' : 'text-sm'
            }`}
          >
            {review.accuracyBlack}%
          </span>
          <div className="flex items-center gap-1.5 min-w-0 justify-end">
            <span className="text-[11px] font-medium text-stone-700 dark:text-stone-200 truncate">
              {blackLabel ?? t.review.filterBlack}
            </span>
            <span className="h-3 w-3 rounded-sm bg-stone-800 border border-stone-600 shrink-0" />
          </div>
        </div>
      </div>

      {/* 3-Column Category Breakdown: [White Count] | [Icon + Category] | [Black Count] */}
      <div className="divide-y divide-stone-200/70 dark:divide-stone-800/70">
        {MOVE_CATEGORY_ORDER.map((category) => {
          const visual = CATEGORY_VISUALS[category];
          const whiteCount = white[category];
          const blackCount = black[category];

          return (
            <div
              key={category}
              data-testid={`stat-row-${category}`}
              className={`grid grid-cols-[3.25rem_1fr_3.25rem] items-center gap-2 ${
                isSidebar ? 'py-[2.5px] text-[11px]' : 'py-1.5 text-xs'
              }`}
            >
              <span
                data-testid={`stat-white-${category}`}
                className={`text-center font-mono font-bold ${
                  whiteCount > 0 ? visual.textClass : 'text-stone-400 dark:text-stone-600'
                }`}
              >
                {whiteCount}
              </span>

              <div
                className={`mx-auto grid items-center min-w-0 ${
                  isSidebar
                    ? 'w-[8.75rem] grid-cols-[1.125rem_1fr] gap-1.5'
                    : 'w-[10.25rem] grid-cols-[1.25rem_1fr] gap-2'
                }`}
              >
                <span
                  data-testid={`stat-icon-${category}`}
                  className={`inline-flex items-center justify-center rounded-full font-extrabold text-white leading-none shrink-0 tracking-tighter ${visual.bgClass} ${
                    isSidebar ? 'w-[18px] h-[18px] text-[9px]' : 'w-5 h-5 text-[10px]'
                  }`}
                >
                  {visual.symbol}
                </span>
                <span className="font-medium text-stone-700 dark:text-stone-200 text-left truncate">
                  {t.review.categories[category]}
                </span>
              </div>

              <span
                data-testid={`stat-black-${category}`}
                className={`text-center font-mono font-bold ${
                  blackCount > 0 ? visual.textClass : 'text-stone-400 dark:text-stone-600'
                }`}
              >
                {blackCount}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
