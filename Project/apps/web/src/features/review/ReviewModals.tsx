import type { NormalizedScore } from '@chess/engine-adapter';
import {
  formatScore,
  type BasicGameReview,
  type RetryAttemptEvaluation,
  type ReviewedMove,
} from '@chess/review-core';
import { BarChart3, ListOrdered, RotateCcw, Settings, Share2, Sparkles } from 'lucide-react';
import { AIConfigModal } from '../../components/AIConfigModal';
import { MoveList } from '../../components/MoveList';
import { ReviewStatsCard, type ReviewCategoryFilter } from '../../components/ReviewStatsCard';
import { StudyBoardModal, type StudyLabLaunchRequest } from '../../components/StudyBoardModal';
import { Button, Modal } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import type { AiCoachConfig } from '../../services/aiCoach';
import type { ReviewDepthPreset } from '../../services/engineService';
import type { StoredGame } from '../../services/storage';
import type { RetryLineItem } from './useRetryAlternative';

export function RetryPanel({
  retryTarget,
  retryLine,
  retryBusy,
  retryBotThinking,
  retryEval,
  retryPlayedSan,
  retryCurrentScore,
  onReset,
  onExit,
}: {
  retryTarget: ReviewedMove;
  retryLine: RetryLineItem[];
  retryBusy: boolean;
  retryBotThinking: boolean;
  retryEval: RetryAttemptEvaluation | null;
  retryPlayedSan: string | null;
  retryCurrentScore: NormalizedScore | null;
  onReset: () => void;
  onExit: () => void;
}) {
  const { t } = useI18n();

  return (
    <div
      data-testid="retry-panel"
      className="shrink-0 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold flex items-center gap-1.5">
          <RotateCcw className="w-4 h-4 text-amber-500" />
          {t.review.tryAlternative}: {retryTarget.moveNumber}
          {retryTarget.color === 'w' ? '.' : '...'} {retryTarget.san}
        </h3>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="retry-reset-btn"
            onClick={onReset}
            className="px-2.5 py-1 rounded-lg border border-stone-400 dark:border-stone-600 hover:bg-stone-200 dark:hover:bg-stone-800 text-xs font-medium cursor-pointer"
          >
            {t.review.retryReset}
          </button>
          <button
            type="button"
            data-testid="back-to-review-btn"
            onClick={onExit}
            className="px-2.5 py-1 rounded-lg bg-stone-900 text-white hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 text-xs font-medium transition cursor-pointer"
          >
            {t.review.backToReview}
          </button>
        </div>
      </div>
      <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-200">
        {retryLine.length > 0 ? t.review.retryContinueHint : t.review.retryPrompt}
      </p>

      {retryLine.length > 0 && (
        <div
          data-testid="retry-line"
          className="rounded-lg bg-white/75 dark:bg-stone-900/75 border border-stone-300 dark:border-stone-700 px-2.5 py-1.5 font-mono text-xs sm:text-[13px] text-stone-800 dark:text-stone-100 leading-relaxed"
        >
          {retryLine
            .map((m) => `${m.moveNumber}${m.color === 'w' ? '.' : '...'} ${m.san}`)
            .join(' ')}
        </div>
      )}

      {retryBusy && (
        <p className="text-xs sm:text-sm font-medium text-amber-600 dark:text-amber-400">
          {retryBotThinking ? t.review.retryBotThinking : t.review.evaluatingAttempt}
        </p>
      )}

      {retryEval && retryPlayedSan && (
        <div
          data-testid="retry-feedback"
          className="rounded-lg bg-white/80 dark:bg-stone-900/90 p-3 text-xs sm:text-sm space-y-1.5 border border-stone-300 dark:border-stone-700"
        >
          <p className="font-semibold">
            {retryPlayedSan} ({formatScore(retryCurrentScore ?? retryEval.scoreAfter)})
          </p>
          <p className="text-stone-700 dark:text-stone-300">
            {t.review.attemptOutcome[retryEval.outcome]}
          </p>
        </div>
      )}
    </div>
  );
}

interface ReviewModalsProps {
  game: StoredGame;
  review: BasicGameReview | undefined;
  activePly: number;
  isDesktopReview: boolean;
  readOnlyShared: boolean;
  isAuthenticated: boolean;
  categoryFilter: ReviewCategoryFilter | null;
  movesModalOpen: boolean;
  onCloseMovesModal: () => void;
  statsModalOpen: boolean;
  onCloseStatsModal: () => void;
  analysisSettingsOpen: boolean;
  onCloseAnalysisSettings: () => void;
  depthPreset: ReviewDepthPreset;
  onDepthPresetChange: (preset: ReviewDepthPreset) => void;
  analyzing: boolean;
  onStartAnalysis: (preset: ReviewDepthPreset) => void;
  shareModalOpen: boolean;
  onCloseShareModal: () => void;
  canIncludeAiInShare: boolean;
  includeAiInShare: boolean;
  onIncludeAiInShareChange: (next: boolean) => void;
  shareBusy: boolean;
  shareCopied: boolean;
  onPublishShare: () => void;
  studyLabRequest: StudyLabLaunchRequest | null;
  onCloseStudyLab: () => void;
  onStudyLessonSaved: () => void;
  aiModalOpen: boolean;
  onOpenAiSettings: () => void;
  onCloseAiModal: () => void;
  aiConfig: AiCoachConfig;
  onSaveAiConfig: (next: AiCoachConfig) => void;
  onSelectPly: (ply: number) => void;
  onSelectCategoryFilter: (filter: ReviewCategoryFilter | null) => void;
}

export function ReviewModals({
  game,
  review,
  activePly,
  isDesktopReview,
  readOnlyShared,
  isAuthenticated,
  categoryFilter,
  movesModalOpen,
  onCloseMovesModal,
  statsModalOpen,
  onCloseStatsModal,
  analysisSettingsOpen,
  onCloseAnalysisSettings,
  depthPreset,
  onDepthPresetChange,
  analyzing,
  onStartAnalysis,
  shareModalOpen,
  onCloseShareModal,
  canIncludeAiInShare,
  includeAiInShare,
  onIncludeAiInShareChange,
  shareBusy,
  shareCopied,
  onPublishShare,
  studyLabRequest,
  onCloseStudyLab,
  onStudyLessonSaved,
  aiModalOpen,
  onOpenAiSettings,
  onCloseAiModal,
  aiConfig,
  onSaveAiConfig,
  onSelectPly,
  onSelectCategoryFilter,
}: ReviewModalsProps) {
  const { t } = useI18n();

  return (
    <>
      <Modal
        open={movesModalOpen}
        onClose={onCloseMovesModal}
        size="md"
        testId="moves-modal"
        closeTestId="close-moves-modal-btn"
        closeLabel={t.review.closeMovesModal}
        title={
          <span className="inline-flex items-center gap-2">
            <ListOrdered className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            {t.review.movesModalTitle}
          </span>
        }
        panelClassName="max-h-[75dvh]"
        bodyClassName="p-3 flex flex-col"
      >
        <MoveList
          moves={game.moves}
          activePly={activePly}
          onSelectPly={(ply) => {
            onSelectPly(ply);
            onCloseMovesModal();
          }}
          emptyText={t.play.noMovesYet}
        />
      </Modal>

      {!isDesktopReview && review && (
        <Modal
          open={statsModalOpen}
          onClose={onCloseStatsModal}
          size="md"
          testId="review-stats-modal"
          closeTestId="close-stats-modal-btn"
          closeLabel={t.review.closeMovesModal}
          title={
            <span className="inline-flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              {t.review.statsTitle}
            </span>
          }
          bodyClassName="p-3.5"
        >
          <ReviewStatsCard
            review={review}
            variant="modal"
            whiteLabel={game.whiteName}
            blackLabel={game.blackName}
            activeFilter={categoryFilter}
            onSelectFilter={onSelectCategoryFilter}
          />
        </Modal>
      )}

      {!readOnlyShared && (
        <Modal
          open={analysisSettingsOpen}
          onClose={onCloseAnalysisSettings}
          size="sm"
          testId="review-settings-modal"
          closeTestId="close-review-settings-btn"
          closeLabel={t.review.closeMovesModal}
          title={
            <span className="inline-flex items-center gap-1.5">
              <Settings className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              {t.review.analysisSettingsTitle}
            </span>
          }
        >
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="review-depth-select"
                className="block text-xs font-medium text-stone-600 dark:text-stone-400"
              >
                {t.review.depthLabel}
              </label>
              <select
                id="review-depth-select"
                data-testid="review-depth-select"
                value={depthPreset}
                disabled={analyzing}
                onChange={(e) => onDepthPresetChange(e.target.value as ReviewDepthPreset)}
                className="w-full rounded-lg border border-line-strong bg-surface-subtle px-3 py-2 text-sm"
              >
                <option value="fast">{t.review.depthPresets.fast}</option>
                <option value="standard">{t.review.depthPresets.standard}</option>
                <option value="deep">{t.review.depthPresets.deep}</option>
              </select>
            </div>

            <Button
              variant="primary"
              size="md"
              data-testid="reanalyze-btn"
              disabled={analyzing}
              onClick={() => {
                onCloseAnalysisSettings();
                onStartAnalysis(depthPreset);
              }}
              className="w-full"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              {t.review.reanalyze}
            </Button>
          </div>
        </Modal>
      )}

      {!readOnlyShared && isAuthenticated && (
        <Modal
          open={shareModalOpen}
          onClose={onCloseShareModal}
          size="sm"
          testId="share-review-modal"
          closeLabel={t.review.shareModal.cancel}
          title={
            <span className="inline-flex items-center gap-1.5">
              <Share2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              {t.review.shareModal.title}
            </span>
          }
        >
          <div className="space-y-3">
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              {t.review.shareModal.description}
            </p>
            {canIncludeAiInShare ? (
              <label className="flex items-start gap-2 rounded-lg border border-emerald-600/30 bg-emerald-500/6 p-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="share-include-ai-checkbox"
                  checked={includeAiInShare}
                  onChange={(e) => onIncludeAiInShareChange(e.target.checked)}
                  className="mt-0.5 rounded accent-emerald-600"
                />
                <span className="space-y-0.5">
                  <span className="block font-medium text-stone-800 dark:text-stone-100">
                    {t.review.shareModal.includeAiLabel}
                  </span>
                  <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                    {t.review.shareModal.includeAiHint}
                  </span>
                </span>
              </label>
            ) : (
              <p className="rounded-lg border border-line-subtle bg-surface-subtle p-2 text-[11px] text-stone-500 dark:text-stone-400">
                {t.review.shareModal.noAiHint}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={onCloseShareModal}>
                {t.review.shareModal.cancel}
              </Button>
              <Button
                variant="primary"
                data-testid="confirm-share-review-btn"
                disabled={shareBusy}
                onClick={onPublishShare}
              >
                {shareCopied ? t.review.shareModal.copiedBtn : t.review.shareModal.copyLinkBtn}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {studyLabRequest && (
        <StudyBoardModal
          request={studyLabRequest}
          aiConfig={aiConfig}
          isDesktop={isDesktopReview}
          onOpenAiSettings={onOpenAiSettings}
          onLessonSaved={onStudyLessonSaved}
          onClose={onCloseStudyLab}
        />
      )}

      {aiModalOpen && (
        <AIConfigModal
          initialConfig={aiConfig}
          onSave={onSaveAiConfig}
          onClose={onCloseAiModal}
        />
      )}
    </>
  );
}
