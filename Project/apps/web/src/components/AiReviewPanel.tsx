import { useMemo, useState } from 'react';
import {
  buildLocalExplanation,
  getStudyPresets,
  type BasicGameReview,
  type CompactMoveDigest,
  type HolisticGameDigest,
  type MatchedGameReferences,
  type ReviewedMove,
} from '@chess/review-core';
import {
  Bot,
  Check,
  Copy,
  Maximize2,
  Minimize2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useSavedStudyLessons } from '../hooks/useSavedStudyLessons';
import { useI18n } from '../i18n/I18nContext';
import {
  isAiConfigured,
  type AiCoachConfig,
  type HolisticAiReport,
  type HolisticCoverageMode,
  type HolisticFollowUpItem,
  type HolisticProgressEvent,
} from '../services/aiCoach';
import { AiActiveMoveBubble } from './ai-review/AiActiveMoveBubble';
import { AiMomentsTab, AiPhasesTab } from './ai-review/AiPhasesAndMomentsTabs';
import { AiQuestionBar } from './ai-review/AiQuestionBar';
import { AiReferencesTab } from './ai-review/AiReferencesTab';
import { AiStudyTab } from './ai-review/AiStudyTab';
import { AiPreGenerateState, AiSummaryTab } from './ai-review/AiSummaryTab';
import { AiTimelineTab } from './ai-review/AiTimelineTab';
import type { StudyLabLaunchRequest } from './StudyBoardModal';

interface AiReviewPanelProps {
  review: BasicGameReview;
  digest: HolisticGameDigest;
  matchedRefs: MatchedGameReferences;
  activePly: number;
  aiConfig: AiCoachConfig;
  report: HolisticAiReport | null;
  reportMeta: {
    model: string;
    provider: string;
    coverageMode: HolisticCoverageMode;
    reviewDepth: number;
    createdAt: string;
    isShared?: boolean;
  } | null;
  followUps: HolisticFollowUpItem[];
  generating: boolean;
  progress: HolisticProgressEvent | null;
  error: string | null;
  coverageMode: HolisticCoverageMode;
  readOnlyShared: boolean;
  isDesktop: boolean;
  mobileBoardCollapsed: boolean;
  studyLessonsRefreshKey: number;
  onToggleMobileBoard: () => void;
  onCoverageModeChange: (mode: HolisticCoverageMode) => void;
  onSelectPly: (ply: number) => void;
  onGenerate: (mode: HolisticCoverageMode) => void;
  onCancelGenerate: () => void;
  onOpenAiSettings: () => void;
  onExplainRoutineMove: (move: CompactMoveDigest) => Promise<void>;
  explainingPly: number | null;
  onAskQuestion: (question: string) => Promise<void>;
  questionBusy: boolean;
  onCopyMarkdown: () => void;
  markdownCopied: boolean;
  onOpenStudyLab: (req: StudyLabLaunchRequest) => void;
}

type AiSubTab = 'summary' | 'phases' | 'decisive' | 'moves' | 'references' | 'study';

export function AiReviewPanel({
  review,
  digest,
  matchedRefs,
  activePly,
  aiConfig,
  report,
  reportMeta,
  followUps,
  generating,
  progress,
  error,
  coverageMode,
  readOnlyShared,
  isDesktop,
  mobileBoardCollapsed,
  studyLessonsRefreshKey,
  onToggleMobileBoard,
  onCoverageModeChange,
  onSelectPly,
  onGenerate,
  onCancelGenerate,
  onOpenAiSettings,
  onExplainRoutineMove,
  explainingPly,
  onAskQuestion,
  questionBusy,
  onCopyMarkdown,
  markdownCopied,
  onOpenStudyLab,
}: AiReviewPanelProps) {
  const { t, locale } = useI18n();
  const [activeSubTab, setActiveSubTab] = useState<AiSubTab>('summary');
  const [regenMenuOpen, setRegenMenuOpen] = useState(false);

  const { savedLessons, removeLesson } = useSavedStudyLessons(studyLessonsRefreshKey);
  const aiConfigured = isAiConfigured(aiConfig);
  const isStale = Boolean(reportMeta && reportMeta.reviewDepth !== review.depth);
  const studyPresets = useMemo(() => getStudyPresets(locale), [locale]);

  const moveByPly = useMemo(() => {
    const map = new Map<number, CompactMoveDigest>();
    for (const m of digest.moves) map.set(m.ply, m);
    return map;
  }, [digest.moves]);

  const reviewedByPly = useMemo(() => {
    const map = new Map<number, ReviewedMove>();
    for (const rm of review.moves) map.set(rm.ply, rm);
    return map;
  }, [review.moves]);

  const noteByPly = useMemo(() => {
    const map = new Map<number, { contextNote: string; connectionToGame?: string }>();
    for (const note of report?.moveNotes ?? []) {
      map.set(note.ply, {
        contextNote: note.contextNote,
        connectionToGame: note.connectionToGame,
      });
    }
    return map;
  }, [report]);

  const activeMoveDigest = activePly > 0 ? (moveByPly.get(activePly) ?? null) : null;
  const activeMoveReviewed = activePly > 0 ? (reviewedByPly.get(activePly) ?? null) : null;
  const activeMoveAiNote = activePly > 0 ? (noteByPly.get(activePly) ?? null) : null;
  const activeMoveLocalText = activeMoveReviewed
    ? buildLocalExplanation(activeMoveReviewed, locale, review.opening)
    : '';

  const gameContextSummary = useMemo(() => {
    const parts = [
      `${digest.whiteName} vs ${digest.blackName} (${digest.result})`,
      digest.opening ? `${digest.opening.eco} ${digest.opening.name}` : '',
      report?.headline ? report.headline : '',
    ].filter(Boolean);
    return parts.join(' · ');
  }, [digest.blackName, digest.opening, digest.result, digest.whiteName, report?.headline]);

  const handleJumpToPly = (ply: number) => {
    onSelectPly(ply);
    if (!isDesktop && mobileBoardCollapsed) {
      onToggleMobileBoard();
    }
  };

  const subTabs: Array<{ id: AiSubTab; label: string; count?: number }> = [
    { id: 'summary', label: t.review.aiReport.anchors.summary },
    { id: 'phases', label: t.review.aiReport.anchors.phases },
    {
      id: 'decisive',
      label: t.review.aiReport.anchors.decisive,
      count: report?.decisiveMoments.length || undefined,
    },
    {
      id: 'moves',
      label: t.review.aiReport.anchors.moves,
      count: digest.moves.length || undefined,
    },
    { id: 'references', label: t.review.aiReport.anchors.references },
    { id: 'study', label: t.review.aiReport.anchors.study },
  ];

  const hasReportContent = Boolean(
    report &&
      (report.executiveSummary.trim().length > 0 ||
        report.phases.length > 0 ||
        report.decisiveMoments.length > 0),
  );

  return (
    <div
      data-testid="ai-review-panel"
      className={`flex-1 min-h-0 flex flex-col rounded-xl border border-line-subtle bg-surface-card overflow-hidden ${
        !mobileBoardCollapsed ? 'max-lg:[@media(max-height:740px)]:min-h-[320px]' : ''
      }`}
    >
      {/* 1. Compact Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-line-subtle bg-surface-subtle">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span className="text-xs font-bold truncate">{t.review.aiReport.title}</span>
          {reportMeta?.isShared && (
            <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold shrink-0">
              {t.review.aiReport.sharedBadge}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0 relative">
          {!isDesktop && (
            <button
              type="button"
              data-testid="ai-toggle-mobile-board-btn"
              onClick={onToggleMobileBoard}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px] font-medium hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              {mobileBoardCollapsed ? (
                <>
                  <Minimize2 className="w-3 h-3" />
                  <span>{t.review.aiReport.showBoardBtn}</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3 h-3" />
                  <span>{t.review.aiReport.expandReportBtn}</span>
                </>
              )}
            </button>
          )}
          {hasReportContent && (
            <button
              type="button"
              data-testid="ai-copy-markdown-btn"
              onClick={onCopyMarkdown}
              title={t.review.aiReport.copyMarkdownBtn}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px] hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              {markdownCopied ? (
                <Check className="w-3 h-3 text-emerald-500" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </button>
          )}
          {hasReportContent && !readOnlyShared && aiConfigured && (
            <div className="relative">
              <button
                type="button"
                data-testid="ai-regenerate-report-btn"
                disabled={generating}
                onClick={() => setRegenMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${generating ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{t.review.aiReport.regenerateBtn}</span>
              </button>
              {regenMenuOpen && (
                <div className="absolute right-0 mt-1 w-56 z-30 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1f1d1a] p-2 shadow-xl space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 px-1">
                    {t.review.aiReport.coverageLabel}
                  </p>
                  {(['hybrid', 'full'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`ai-regen-${mode}`}
                      onClick={() => {
                        setRegenMenuOpen(false);
                        onCoverageModeChange(mode);
                        onGenerate(mode);
                      }}
                      className={`w-full text-left rounded-lg px-2 py-1.5 text-[11px] transition cursor-pointer ${
                        coverageMode === mode
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 font-semibold'
                          : 'hover:bg-stone-100 dark:hover:bg-stone-800'
                      }`}
                    >
                      <span className="block font-bold">
                        {mode === 'hybrid'
                          ? t.review.aiReport.coverageHybrid
                          : t.review.aiReport.coverageFull}
                      </span>
                      <span className="block text-[10px] text-stone-500 dark:text-stone-400 leading-snug">
                        {mode === 'hybrid'
                          ? t.review.aiReport.coverageHybridHint
                          : t.review.aiReport.coverageFullHint}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 2. Isolated Sub-Tab Bar */}
      {(hasReportContent || !generating) && (
        <div
          data-testid="ai-subtabs-bar"
          className="shrink-0 flex items-center gap-0.5 px-2 pt-1.5 border-b border-line-subtle bg-surface-subtle/60 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {(hasReportContent
            ? subTabs
            : [
                { id: 'summary' as AiSubTab, label: t.review.aiReport.anchors.summary },
                { id: 'study' as AiSubTab, label: t.review.aiReport.anchors.study },
              ]
          ).map((tab) => {
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`ai-subtab-${tab.id}`}
                onClick={() => setActiveSubTab(tab.id)}
                className={`relative inline-flex items-center gap-1 px-2.5 pb-2 pt-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer border-b-2 ${
                  active
                    ? 'border-emerald-500 text-emerald-600 dark:text-emerald-300'
                    : 'border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`px-1 py-0.2 rounded-full font-mono text-[10px] leading-tight ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-200'
                        : 'bg-stone-200/80 dark:bg-stone-800 text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* 3. Persistent Active Move Bubble */}
      {hasReportContent && activeSubTab !== 'study' && (
        <AiActiveMoveBubble
          activePly={activePly}
          activeMoveDigest={activeMoveDigest}
          activeMoveReviewed={activeMoveReviewed}
          activeMoveAiNote={activeMoveAiNote}
          activeMoveLocalText={activeMoveLocalText}
          digest={digest}
          headline={report?.headline}
          showSeeTimeline={activeSubTab !== 'moves'}
          readOnlyShared={readOnlyShared}
          aiConfigured={aiConfigured}
          explainingPly={explainingPly}
          gameContextSummary={gameContextSummary}
          onSeeTimeline={() => setActiveSubTab('moves')}
          onExplainRoutineMove={onExplainRoutineMove}
          onOpenStudyLab={onOpenStudyLab}
        />
      )}

      {/* 4. Isolated Active Sub-Tab Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3 text-xs">
        {error && (
          <div
            data-testid="ai-review-error"
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-rose-700 dark:text-rose-300 text-xs"
          >
            {error}
          </div>
        )}

        {isStale && reportMeta && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
            <p className="text-[11px]">
              {t.review.aiReport.staleBanner
                .replace('{oldDepth}', String(reportMeta.reviewDepth))
                .replace('{newDepth}', String(review.depth))}
            </p>
            {!readOnlyShared && aiConfigured && (
              <button
                type="button"
                onClick={() => onGenerate(coverageMode)}
                className="shrink-0 px-2 py-1 rounded-md border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 text-[11px] font-medium transition-colors cursor-pointer"
              >
                {t.review.aiReport.regenerateBtn}
              </button>
            )}
          </div>
        )}

        {generating && (
          <div
            data-testid="ai-review-progress"
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-200">
                <Bot className="w-4 h-4 animate-pulse shrink-0" />
                <span>
                  {progress?.stage === 'batch'
                    ? `${t.review.aiReport.generatingBatch} (${progress.done}/${progress.total})`
                    : t.review.aiReport.generatingMain}
                </span>
              </div>
              <button
                type="button"
                onClick={onCancelGenerate}
                className="text-[11px] underline text-stone-600 dark:text-stone-300 cursor-pointer shrink-0"
              >
                {t.review.aiReport.cancelBtn}
              </button>
            </div>
            <div className="h-1.5 w-full rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{
                  width:
                    progress?.stage === 'batch' && progress.total > 0
                      ? `${Math.max(25, Math.round((progress.done / progress.total) * 100))}%`
                      : '45%',
                }}
              />
            </div>
          </div>
        )}

        {activeSubTab === 'study' && (
          <AiStudyTab
            studyPlan={report?.studyPlan ?? []}
            humanColor={digest.humanColor}
            gameContextSummary={gameContextSummary}
            aiConfigured={aiConfigured}
            studyPresets={studyPresets}
            savedLessons={savedLessons}
            onDeleteSavedLesson={removeLesson}
            onOpenStudyLab={onOpenStudyLab}
          />
        )}

        {!hasReportContent && !generating && activeSubTab !== 'study' && (
          <AiPreGenerateState
            digest={digest}
            coverageMode={coverageMode}
            readOnlyShared={readOnlyShared}
            aiConfigured={aiConfigured}
            onCoverageModeChange={onCoverageModeChange}
            onGenerate={onGenerate}
            onOpenAiSettings={onOpenAiSettings}
          />
        )}

        {hasReportContent && report && activeSubTab === 'summary' && (
          <AiSummaryTab digest={digest} report={report} reportMeta={reportMeta} />
        )}

        {hasReportContent && report && activeSubTab === 'phases' && (
          <AiPhasesTab digest={digest} report={report} onJumpToPly={handleJumpToPly} />
        )}

        {hasReportContent && report && activeSubTab === 'decisive' && (
          <AiMomentsTab
            report={report}
            activePly={activePly}
            moveByPly={moveByPly}
            onJumpToPly={handleJumpToPly}
          />
        )}

        {hasReportContent && report && activeSubTab === 'moves' && (
          <AiTimelineTab
            digest={digest}
            opening={review.opening}
            activePly={activePly}
            reviewedByPly={reviewedByPly}
            noteByPly={noteByPly}
            readOnlyShared={readOnlyShared}
            aiConfigured={aiConfigured}
            explainingPly={explainingPly}
            onJumpToPly={handleJumpToPly}
            onExplainRoutineMove={onExplainRoutineMove}
          />
        )}

        {hasReportContent && report && activeSubTab === 'references' && (
          <AiReferencesTab
            digest={digest}
            matchedRefs={matchedRefs}
            report={report}
            studyPresets={studyPresets}
            moveByPly={moveByPly}
            aiConfigured={aiConfigured}
            gameContextSummary={gameContextSummary}
            onJumpToPly={handleJumpToPly}
            onOpenStudyLab={onOpenStudyLab}
          />
        )}
      </div>

      {/* 5 & 6. Q&A Drawer & Compact Bottom Bar */}
      <AiQuestionBar
        followUps={followUps}
        questionBusy={questionBusy}
        aiConfigured={aiConfigured}
        readOnlyShared={readOnlyShared}
        onAskQuestion={onAskQuestion}
        onJumpToPly={handleJumpToPly}
      />
    </div>
  );
}
