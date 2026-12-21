import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bot,
  Download,
  ListOrdered,
  MoreHorizontal,
  RefreshCw,
  Settings,
  Share2,
  Sparkles,
  Star,
} from 'lucide-react';
import { CATEGORY_VISUALS } from '../../components/categoryVisuals';
import type { ReviewCategoryFilter } from '../../components/ReviewStatsCard';
import { useI18n } from '../../i18n/I18nContext';
import { isAiConfigured, type AiCoachConfig } from '../../services/aiCoach';

interface ReviewToolbarProps {
  readOnlyShared: boolean;
  isAuthenticated: boolean;
  isDesktopReview: boolean;
  isFavorite: boolean;
  hasReview: boolean;
  analyzing: boolean;
  movesCount: number;
  categoryFilter: ReviewCategoryFilter | null;
  reviewTab: 'standard' | 'ai';
  hasRealHolisticReport: boolean;
  shareBusy: boolean;
  shareCopied: boolean;
  aiConfig: AiCoachConfig;
  onToggleFavorite: () => void;
  onOpenMovesModal: () => void;
  onOpenStatsModal: () => void;
  onSelectReviewTab: (tab: 'standard' | 'ai') => void;
  onOpenShareModal: () => void;
  onExportAnnotatedPgn: () => void;
  onOpenAiSettings: () => void;
  onFlipBoard: () => void;
  onOpenAnalysisSettings: () => void;
}

export function ReviewToolbar({
  readOnlyShared,
  isAuthenticated,
  isDesktopReview,
  isFavorite,
  hasReview,
  analyzing,
  movesCount,
  categoryFilter,
  reviewTab,
  hasRealHolisticReport,
  shareBusy,
  shareCopied,
  aiConfig,
  onToggleFavorite,
  onOpenMovesModal,
  onOpenStatsModal,
  onSelectReviewTab,
  onOpenShareModal,
  onExportAnnotatedPgn,
  onOpenAiSettings,
  onFlipBoard,
  onOpenAnalysisSettings,
}: ReviewToolbarProps) {
  const { t } = useI18n();
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreMenuOpen]);

  return (
    <div
      data-testid="review-toolbar"
      className="shrink-0 relative flex items-center justify-between gap-1 sm:gap-1.5 rounded-xl border border-line-subtle bg-surface-card px-1.5 sm:px-2 py-1 lg:px-2.5"
    >
      <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 overflow-hidden">
        {readOnlyShared && (
          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium shrink-0">
            <Share2 className="w-3 h-3" />
            <span className="hidden sm:inline">{t.review.sharedReadOnlyBadge}</span>
          </div>
        )}
        <button
          type="button"
          data-testid="open-moves-modal-btn"
          onClick={onOpenMovesModal}
          title={t.review.movesModalTitle}
          className="h-7 lg:h-auto inline-flex items-center gap-1 px-2 py-0.5 lg:py-1 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset text-[11px] sm:text-xs font-medium whitespace-nowrap min-w-0 transition-colors cursor-pointer"
        >
          <ListOrdered className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate tabular-nums">
            <span className="hidden sm:inline">{t.review.movesModalBtn} </span>({movesCount})
          </span>
        </button>
        {!isDesktopReview && hasReview && !analyzing && (
          <button
            type="button"
            data-testid="open-stats-modal-btn"
            onClick={onOpenStatsModal}
            title={t.review.statsTitle}
            className={`h-7 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] sm:text-xs font-medium whitespace-nowrap min-w-0 transition-colors cursor-pointer ${
              categoryFilter
                ? 'border-emerald-600/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-line-strong bg-surface-subtle hover:bg-surface-inset'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="hidden sm:inline truncate">{t.review.statsBtn}</span>
            {categoryFilter && (
              <span
                data-testid="mobile-filter-indicator"
                style={{ backgroundColor: CATEGORY_VISUALS[categoryFilter.category].hex }}
                className="w-2 h-2 rounded-full shrink-0"
              />
            )}
          </button>
        )}
        {hasReview && !analyzing && (
          <div
            data-testid="review-mode-switch"
            className="inline-flex items-center rounded-lg border border-line-subtle bg-surface-inset/80 p-0.5 shrink-0"
          >
            <button
              type="button"
              data-testid="review-tab-standard"
              title={t.review.tabs.standardTitle}
              onClick={() => onSelectReviewTab('standard')}
              className={`h-6 px-2 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                reviewTab === 'standard'
                  ? 'bg-surface-card text-stone-900 dark:text-stone-50 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              {t.review.tabs.standard}
            </button>
            <button
              type="button"
              data-testid="review-tab-ai"
              title={t.review.tabs.aiTitle}
              onClick={() => onSelectReviewTab('ai')}
              className={`h-6 inline-flex items-center gap-1 px-2 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                reviewTab === 'ai'
                  ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>{t.review.tabs.ai}</span>
              {hasRealHolisticReport && (
                <span
                  data-testid="ai-report-ready-dot"
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    reviewTab === 'ai' ? 'bg-white/90' : 'bg-emerald-600 dark:bg-emerald-400'
                  }`}
                />
              )}
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {!readOnlyShared && (
          <button
            type="button"
            data-testid="review-favorite-btn"
            aria-pressed={isFavorite}
            onClick={onToggleFavorite}
            title={isFavorite ? t.history.favoriteRemove : t.history.favoriteAdd}
            aria-label={isFavorite ? t.history.favoriteRemove : t.history.favoriteAdd}
            className={`h-7 w-7 lg:h-auto lg:w-auto inline-flex items-center justify-center lg:p-1.5 rounded-lg border transition-colors cursor-pointer ${
              isFavorite
                ? 'border-amber-400/45 bg-amber-500/10 text-amber-500 dark:text-amber-400 hover:bg-amber-500/15'
                : 'border-line-strong bg-surface-subtle hover:bg-surface-inset text-stone-600 dark:text-stone-300 hover:text-amber-500 dark:hover:text-amber-400'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`} />
          </button>
        )}
        {!readOnlyShared && isAuthenticated && (
          <button
            type="button"
            data-testid="share-review-btn"
            disabled={!hasReview || shareBusy}
            onClick={onOpenShareModal}
            title={t.review.shareBtn}
            className="hidden min-[400px]:inline-flex h-7 w-7 lg:h-auto lg:w-auto items-center justify-center lg:gap-1 lg:px-2 lg:py-1 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset disabled:opacity-40 text-xs font-medium transition-colors cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">
              {shareCopied ? t.review.sharedCopied : t.review.shareBtn}
            </span>
          </button>
        )}
        <button
          type="button"
          data-testid="export-annotated-pgn-btn"
          disabled={!hasReview}
          onClick={onExportAnnotatedPgn}
          title={t.review.exportAnnotatedPgn}
          className="hidden min-[400px]:inline-flex h-7 w-7 lg:h-auto lg:w-auto items-center justify-center lg:p-1.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset disabled:opacity-40 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="ai-settings-btn"
          onClick={onOpenAiSettings}
          title={t.review.aiSettings}
          className={`h-7 w-7 lg:h-auto lg:w-auto inline-flex items-center justify-center lg:p-1.5 rounded-lg border transition-colors cursor-pointer ${
            isAiConfigured(aiConfig)
              ? 'border-emerald-600/45 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
              : 'border-line-strong bg-surface-subtle hover:bg-surface-inset'
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onFlipBoard}
          title={t.play.flipBoard}
          className="hidden min-[400px]:inline-flex h-7 w-7 lg:h-auto lg:w-auto items-center justify-center lg:p-1.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
        {!readOnlyShared && (
          <button
            type="button"
            data-testid="review-settings-btn"
            onClick={onOpenAnalysisSettings}
            title={t.review.analysisSettingsTitle}
            className="hidden min-[400px]:inline-flex h-7 w-7 lg:h-auto lg:w-auto items-center justify-center lg:p-1.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Overflow menu for narrow screens (< 400px) */}
        <div ref={moreMenuRef} className="relative min-[400px]:hidden">
          <button
            type="button"
            data-testid="review-toolbar-more-btn"
            aria-expanded={moreMenuOpen}
            aria-haspopup="menu"
            aria-label={t.review.moreActions}
            title={t.review.moreActions}
            onClick={() => setMoreMenuOpen((open) => !open)}
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {moreMenuOpen && (
            <div
              role="menu"
              data-testid="review-toolbar-more-menu"
              className="absolute right-0 top-full mt-1.5 z-40 min-w-[184px] rounded-xl border border-line-strong bg-surface-card shadow-lg p-1 flex flex-col gap-0.5"
            >
              {!readOnlyShared && isAuthenticated && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={!hasReview || shareBusy}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onOpenShareModal();
                  }}
                  className="h-9 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium text-stone-800 dark:text-stone-100 hover:bg-surface-inset disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{shareCopied ? t.review.sharedCopied : t.review.shareBtn}</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                disabled={!hasReview}
                onClick={() => {
                  setMoreMenuOpen(false);
                  onExportAnnotatedPgn();
                }}
                className="h-9 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium text-stone-800 dark:text-stone-100 hover:bg-surface-inset disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{t.review.exportAnnotatedPgn}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreMenuOpen(false);
                  onFlipBoard();
                }}
                className="h-9 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium text-stone-800 dark:text-stone-100 hover:bg-surface-inset transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>{t.play.flipBoard}</span>
              </button>
              {!readOnlyShared && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onOpenAnalysisSettings();
                  }}
                  className="h-9 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium text-stone-800 dark:text-stone-100 hover:bg-surface-inset transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.review.analysisSettingsTitle}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
