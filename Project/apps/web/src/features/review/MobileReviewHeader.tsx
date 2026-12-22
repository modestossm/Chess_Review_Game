import { ArrowLeft, BarChart3, Settings } from 'lucide-react';
import { CATEGORY_VISUALS } from '../../components/categoryVisuals';
import type { ReviewCategoryFilter } from '../../components/ReviewStatsCard';
import { useI18n } from '../../i18n/I18nContext';

interface MobileReviewHeaderProps {
  hasReview: boolean;
  analyzing: boolean;
  categoryFilter: ReviewCategoryFilter | null;
  onBack: () => void;
  onOpenInspect: () => void;
  onOpenOptions: () => void;
}

export function MobileReviewHeader({
  hasReview,
  analyzing,
  categoryFilter,
  onBack,
  onOpenInspect,
  onOpenOptions,
}: MobileReviewHeaderProps) {
  const { t } = useI18n();

  return (
    <header
      data-testid="review-mobile-header"
      className="lg:hidden shrink-0 h-11 w-full px-1.5 border-b border-line-subtle bg-surface-card/95 backdrop-blur grid grid-cols-[auto_1fr_auto] items-center gap-1"
    >
      <button
        type="button"
        data-testid="review-mobile-back-btn"
        onClick={onBack}
        aria-label={t.review.backShort}
        title={t.review.backShort}
        className="w-9 h-9 rounded-lg flex items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-surface-inset active:scale-95 transition cursor-pointer"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>

      <h1 className="text-center text-sm sm:text-base font-semibold tracking-tight text-stone-900 dark:text-stone-100 truncate px-1">
        {t.review.mobileTitle}
      </h1>

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          data-testid="review-mobile-inspect-btn"
          disabled={!hasReview || analyzing}
          onClick={onOpenInspect}
          aria-label={t.review.inspectTitle}
          title={t.review.inspectTitle}
          className="relative w-9 h-9 rounded-lg flex items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-surface-inset active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
        >
          <BarChart3 className="w-[19px] h-[19px]" />
          {categoryFilter && (
            <span
              data-testid="mobile-filter-indicator"
              style={{ backgroundColor: CATEGORY_VISUALS[categoryFilter.category].hex }}
              className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-surface-card"
            />
          )}
        </button>

        <button
          type="button"
          data-testid="review-mobile-options-btn"
          onClick={onOpenOptions}
          aria-label={t.review.optionsTitle}
          title={t.review.optionsTitle}
          className="w-9 h-9 rounded-lg flex items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-surface-inset active:scale-95 transition cursor-pointer"
        >
          <Settings className="w-[19px] h-[19px]" />
        </button>
      </div>
    </header>
  );
}
