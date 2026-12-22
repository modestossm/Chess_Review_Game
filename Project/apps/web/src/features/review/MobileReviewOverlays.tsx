import { useState } from 'react';
import type { BasicGameReview } from '@chess/review-core';
import {
  BarChart3,
  Bot,
  Download,
  Moon,
  RefreshCw,
  Settings,
  Share2,
  Sparkles,
  Star,
  Sun,
} from 'lucide-react';
import { EvalChart } from '../../components/EvalChart';
import { MoveList } from '../../components/MoveList';
import { ReviewStatsCard, type ReviewCategoryFilter } from '../../components/ReviewStatsCard';
import { Button, Modal, SegmentedControl } from '../../components/ui';
import { useTheme } from '../../contexts/ThemeContext';
import { useI18n } from '../../i18n/I18nContext';
import { isAiConfigured, type AiCoachConfig } from '../../services/aiCoach';
import type { ReviewDepthPreset } from '../../services/engineService';
import type { StoredGame } from '../../services/storage';

interface MobileReviewInspectModalProps {
  open: boolean;
  onClose: () => void;
  game: StoredGame;
  review: BasicGameReview | undefined;
  activePly: number;
  categoryFilter: ReviewCategoryFilter | null;
  onSelectPly: (ply: number) => void;
  onSelectCategoryFilter: (next: ReviewCategoryFilter | null) => void;
  onOpenAiTab: () => void;
}

export function MobileReviewInspectModal({
  open,
  onClose,
  game,
  review,
  activePly,
  categoryFilter,
  onSelectPly,
  onSelectCategoryFilter,
  onOpenAiTab,
}: MobileReviewInspectModalProps) {
  const { t } = useI18n();
  const [section, setSection] = useState<'stats' | 'moves'>('stats');

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      testId="mobile-review-inspect-modal"
      closeLabel={t.review.closeMovesModal}
      title={
        <span className="inline-flex items-center gap-1.5">
          <BarChart3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          {t.review.inspectTitle}
        </span>
      }
      bodyClassName="p-3 sm:p-4 space-y-3"
    >
      <div className="flex items-center gap-2">
        <SegmentedControl
          size="xs"
          fullWidth
          accent="emerald"
          value={section}
          onChange={setSection}
          options={[
            { value: 'stats', label: t.review.statsBtn },
            { value: 'moves', label: `${t.review.movesModalBtn} (${game.moves.length})` },
          ]}
          className="flex-1"
        />
        <Button
          variant="secondary"
          size="xs"
          onClick={() => {
            onClose();
            onOpenAiTab();
          }}
          className="shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          {t.review.tabs.ai}
        </Button>
      </div>

      {section === 'stats' && review ? (
        <div className="space-y-3">
          <EvalChart
            points={review.evalGraph}
            activePly={activePly}
            moves={review.moves}
            turningPointPly={review.turningPointPly}
            onSelectPly={(ply) => {
              onSelectPly(ply);
              onClose();
            }}
          />
          <ReviewStatsCard
            review={review}
            variant="modal"
            whiteLabel={game.whiteName}
            blackLabel={game.blackName}
            activeFilter={categoryFilter}
            onSelectFilter={(next) => {
              onSelectCategoryFilter(next);
              onClose();
            }}
          />
        </div>
      ) : (
        <div className="max-h-[55dvh] overflow-y-auto">
          <MoveList
            moves={game.moves}
            activePly={activePly}
            onSelectPly={(ply) => {
              onSelectPly(ply);
              onClose();
            }}
            emptyText={t.play.noMovesYet}
          />
        </div>
      )}
    </Modal>
  );
}

interface MobileReviewOptionsModalProps {
  open: boolean;
  onClose: () => void;
  readOnlyShared: boolean;
  isAuthenticated: boolean;
  isFavorite: boolean;
  hasReview: boolean;
  analyzing: boolean;
  depthPreset: ReviewDepthPreset;
  onDepthPresetChange: (preset: ReviewDepthPreset) => void;
  onStartAnalysis: (preset: ReviewDepthPreset) => void;
  shareBusy: boolean;
  shareCopied: boolean;
  aiConfig: AiCoachConfig;
  onToggleFavorite: () => void;
  onFlipBoard: () => void;
  onOpenShareModal: () => void;
  onExportAnnotatedPgn: () => void;
  onOpenAiSettings: () => void;
}

export function MobileReviewOptionsModal({
  open,
  onClose,
  readOnlyShared,
  isAuthenticated,
  isFavorite,
  hasReview,
  analyzing,
  depthPreset,
  onDepthPresetChange,
  onStartAnalysis,
  shareBusy,
  shareCopied,
  aiConfig,
  onToggleFavorite,
  onFlipBoard,
  onOpenShareModal,
  onExportAnnotatedPgn,
  onOpenAiSettings,
}: MobileReviewOptionsModalProps) {
  const { t } = useI18n();
  const { theme, toggleTheme } = useTheme();

  const rowBtnClass =
    'w-full h-10 px-3 rounded-lg border border-line-subtle bg-surface-subtle hover:bg-surface-inset flex items-center gap-2.5 text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer';

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      testId="mobile-review-options-modal"
      closeLabel={t.review.closeMovesModal}
      title={
        <span className="inline-flex items-center gap-1.5">
          <Settings className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          {t.review.optionsTitle}
        </span>
      }
      bodyClassName="p-3.5 space-y-3"
    >
      <div className="space-y-1.5">
        {!readOnlyShared && (
          <button
            type="button"
            data-testid="review-favorite-btn"
            aria-pressed={isFavorite}
            onClick={() => {
              onClose();
              onToggleFavorite();
            }}
            className={rowBtnClass}
          >
            <Star
              className={`w-4 h-4 shrink-0 ${
                isFavorite
                  ? 'fill-amber-400 text-amber-500 dark:text-amber-400'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            />
            <span>{isFavorite ? t.history.favoriteRemove : t.history.favoriteAdd}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onFlipBoard();
            onClose();
          }}
          className={rowBtnClass}
        >
          <RefreshCw className="w-4 h-4 shrink-0 text-stone-500 dark:text-stone-400" />
          <span>{t.play.flipBoard}</span>
        </button>

        {!readOnlyShared && isAuthenticated && (
          <button
            type="button"
            data-testid="share-review-btn"
            disabled={!hasReview || shareBusy}
            onClick={() => {
              onClose();
              onOpenShareModal();
            }}
            className={rowBtnClass}
          >
            <Share2 className="w-4 h-4 shrink-0 text-stone-500 dark:text-stone-400" />
            <span>{shareCopied ? t.review.sharedCopied : t.review.shareBtn}</span>
          </button>
        )}

        <button
          type="button"
          data-testid="export-annotated-pgn-btn"
          disabled={!hasReview}
          onClick={() => {
            onExportAnnotatedPgn();
            onClose();
          }}
          className={rowBtnClass}
        >
          <Download className="w-4 h-4 shrink-0 text-stone-500 dark:text-stone-400" />
          <span>{t.review.exportAnnotatedPgn}</span>
        </button>

        <button
          type="button"
          data-testid="ai-settings-btn"
          onClick={() => {
            onClose();
            onOpenAiSettings();
          }}
          className={rowBtnClass}
        >
          <Bot
            className={`w-4 h-4 shrink-0 ${
              isAiConfigured(aiConfig)
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-stone-500 dark:text-stone-400'
            }`}
          />
          <span>{t.review.aiSettings}</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className={rowBtnClass}
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4 shrink-0 text-stone-500 dark:text-stone-400" />
          ) : (
            <Moon className="w-4 h-4 shrink-0 text-stone-500 dark:text-stone-400" />
          )}
          <span>{theme === 'dark' ? t.theme.toLight : t.theme.toDark}</span>
        </button>
      </div>

      {!readOnlyShared && (
        <div className="pt-2.5 border-t border-line-subtle space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="mobile-review-depth-select"
              className="text-xs font-semibold text-stone-600 dark:text-stone-300"
            >
              {t.review.depthLabel}
            </label>
            <select
              id="mobile-review-depth-select"
              data-testid="review-depth-select"
              value={depthPreset}
              disabled={analyzing}
              onChange={(e) => onDepthPresetChange(e.target.value as ReviewDepthPreset)}
              className="rounded-lg border border-line-strong bg-surface-subtle px-2.5 py-1.5 text-xs font-medium text-stone-900 dark:text-stone-100"
            >
              <option value="fast">{t.review.depthPresets.fast}</option>
              <option value="standard">{t.review.depthPresets.standard}</option>
              <option value="deep">{t.review.depthPresets.deep}</option>
            </select>
          </div>
          <Button
            variant="primary"
            size="sm"
            data-testid="reanalyze-btn"
            disabled={analyzing}
            onClick={() => {
              onClose();
              onStartAnalysis(depthPreset);
            }}
            className="w-full"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t.review.reanalyze}
          </Button>
        </div>
      )}
    </Modal>
  );
}
