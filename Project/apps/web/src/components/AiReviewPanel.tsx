import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  buildLocalExplanation,
  formatScore,
  getStudyPresets,
  type BasicGameReview,
  type CompactMoveDigest,
  type DecisiveMomentType,
  type GamePhase,
  type HolisticGameDigest,
  type MatchedGameReferences,
  type ReviewedMove,
  type StudyPerspective,
} from '@chess/review-core';
import {
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  GraduationCap,
  History,
  ListOrdered,
  Maximize2,
  MessageSquare,
  Minimize2,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Zap,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import {
  isAiConfigured,
  type AiCoachConfig,
  type HolisticAiReport,
  type HolisticCoverageMode,
  type HolisticFollowUpItem,
  type HolisticProgressEvent,
} from '../services/aiCoach';
import {
  deleteStudyLesson,
  listSavedStudyLessons,
  type SavedStudyLessonEntry,
} from '../services/storage';
import { CATEGORY_VISUALS } from './categoryVisuals';
import { MoveCategoryBadge } from './ReviewStatsCard';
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

const DECISIVE_STYLE: Record<DecisiveMomentType, string> = {
  opening_deviation: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  turning_point: 'border-pink-500/45 bg-pink-500/10 text-pink-700 dark:text-pink-300',
  decisive_blunder: 'border-rose-500/45 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  missed_win: 'border-orange-500/45 bg-orange-500/10 text-orange-700 dark:text-orange-300',
  brilliant_moment: 'border-teal-500/45 bg-teal-500/10 text-teal-700 dark:text-teal-300',
  endgame_collapse: 'border-red-600/45 bg-red-600/10 text-red-700 dark:text-red-300',
};

const PHASE_ACCENT: Record<GamePhase, string> = {
  opening: 'border-l-[#a88865]',
  middlegame: 'border-l-emerald-500',
  endgame: 'border-l-[#5c8bb0]',
};

const CRITICAL_CATS = new Set(['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder']);

type AiSubTab = 'summary' | 'phases' | 'decisive' | 'moves' | 'references' | 'study';
type MoveTimelineFilter = 'all' | 'commented' | 'critical';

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
  const [timelineFilter, setTimelineFilter] = useState<MoveTimelineFilter>('all');
  const [bubbleExpanded, setBubbleExpanded] = useState<boolean>(false);
  const [qaDrawerOpen, setQaDrawerOpen] = useState<boolean>(false);
  const [regenMenuOpen, setRegenMenuOpen] = useState<boolean>(false);
  const [questionInput, setQuestionInput] = useState<string>('');
  const [studyTopicInput, setStudyTopicInput] = useState<string>('');
  const [studyPerspective, setStudyPerspective] = useState<StudyPerspective>('both');
  const [savedLessons, setSavedLessons] = useState<SavedStudyLessonEntry[]>([]);

  const timelineRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const prevFollowUpCountRef = useRef<number>(followUps.length);

  const aiConfigured = isAiConfigured(aiConfig);
  const isStale = Boolean(reportMeta && reportMeta.reviewDepth !== review.depth);
  const studyPresets = useMemo(() => getStudyPresets(locale), [locale]);

  useEffect(() => {
    let active = true;
    void listSavedStudyLessons()
      .then((list) => {
        if (active) setSavedLessons(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [studyLessonsRefreshKey]);

  useEffect(() => {
    setBubbleExpanded(false);
  }, [activePly]);

  useEffect(() => {
    if (followUps.length > prevFollowUpCountRef.current) {
      setQaDrawerOpen(true);
    }
    prevFollowUpCountRef.current = followUps.length;
  }, [followUps.length]);

  useEffect(() => {
    if (activeSubTab !== 'moves' || activePly <= 0) return;
    timelineRowRefs.current.get(activePly)?.scrollIntoView?.({
      behavior: 'smooth',
      block: 'nearest',
    });
  }, [activePly, activeSubTab]);

  const moveByPly = useMemo(() => {
    const map = new Map<number, CompactMoveDigest>();
    for (const m of digest.moves) {
      map.set(m.ply, m);
    }
    return map;
  }, [digest.moves]);

  const reviewedByPly = useMemo(() => {
    const map = new Map<number, ReviewedMove>();
    for (const rm of review.moves) {
      map.set(rm.ply, rm);
    }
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

  const groupedTimeline = useMemo(() => {
    const filtered = digest.moves.filter((m) => {
      if (timelineFilter === 'commented') return noteByPly.has(m.ply);
      if (timelineFilter === 'critical') return CRITICAL_CATS.has(m.category);
      return true;
    });

    const groups: Array<{ phase: GamePhase; moves: CompactMoveDigest[] }> = [];
    for (const move of filtered) {
      const last = groups[groups.length - 1];
      if (!last || last.phase !== move.phase) {
        groups.push({ phase: move.phase, moves: [move] });
      } else {
        last.moves.push(move);
      }
    }
    return groups;
  }, [digest.moves, noteByPly, timelineFilter]);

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

  const handleSubmitQuestion = async (e: FormEvent) => {
    e.preventDefault();
    const q = questionInput.trim();
    if (!q || questionBusy) return;
    setQuestionInput('');
    setQaDrawerOpen(true);
    await onAskQuestion(q);
  };

  const handleJumpToPly = (ply: number) => {
    onSelectPly(ply);
    if (!isDesktop && mobileBoardCollapsed) {
      onToggleMobileBoard();
    }
  };

  const handleDeleteSavedLesson = async (id: string) => {
    await deleteStudyLesson(id).catch(() => undefined);
    setSavedLessons((prev) => prev.filter((item) => item.id !== id));
  };

  const formatCastlingSummary = (side: 'kingside' | 'queenside' | null) => {
    if (side === 'kingside') return t.review.aiReport.kingCastledShort;
    if (side === 'queenside') return t.review.aiReport.kingCastledLong;
    return t.review.aiReport.kingUncastled;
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

  const studyLauncherSection = (
    <div className="space-y-3">
      <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3 space-y-2.5">
        <div className="space-y-0.5">
          <p className="text-xs font-bold flex items-center gap-1.5">
            <GraduationCap className="w-4 h-4 text-indigo-500" />
            {t.review.studyLab.launcherTitle}
          </p>
          <p className="text-[11px] text-stone-600 dark:text-stone-300 leading-snug">
            {t.review.studyLab.launcherSubtitle}
          </p>
        </div>

        <input
          type="text"
          data-testid="study-launcher-topic-input"
          value={studyTopicInput}
          onChange={(e) => setStudyTopicInput(e.target.value)}
          placeholder={t.review.studyLab.topicPlaceholder}
          className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 p-0.5 text-[10px]">
            {(['w', 'b', 'both'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setStudyPerspective(p)}
                className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                  studyPerspective === p
                    ? 'bg-indigo-600 text-white'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                {t.review.studyLab.perspectives[p]}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="study-launcher-open-btn"
            disabled={!studyTopicInput.trim()}
            onClick={() => {
              onOpenStudyLab({
                topic: studyTopicInput.trim(),
                perspective: studyPerspective,
                gameContextSummary,
                autoGenerate: aiConfigured,
              });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold disabled:opacity-40 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {t.review.studyLab.openBoardBtn}
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          {t.review.studyLab.presetsTitle}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {studyPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`study-preset-${preset.id}`}
              onClick={() =>
                onOpenStudyLab({
                  topic: preset.title,
                  presetId: preset.id,
                  perspective: preset.perspective,
                  gameContextSummary,
                })
              }
              className="text-left rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/60 hover:border-indigo-500/50 hover:bg-indigo-500/5 p-2.5 transition space-y-0.5 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold truncate">{preset.title}</span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold uppercase shrink-0">
                  {preset.eco ?? t.review.studyLab.categories[preset.category ?? 'endgame']}
                </span>
              </div>
              <p className="text-[10px] text-stone-500 dark:text-stone-400 line-clamp-2 leading-snug">
                {preset.overview}
              </p>
            </button>
          ))}
        </div>
      </div>

      {savedLessons.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            {t.review.studyLab.savedLessonsTitle}
          </p>
          <div className="space-y-1">
            {savedLessons.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 px-2.5 py-1.5"
              >
                <button
                  type="button"
                  onClick={() =>
                    onOpenStudyLab({
                      topic: entry.lesson.title,
                      savedLesson: entry.lesson,
                      perspective: entry.lesson.perspective,
                    })
                  }
                  className="text-left min-w-0 flex-1 hover:text-indigo-500 cursor-pointer"
                >
                  <span className="block text-[11px] font-bold truncate">
                    {entry.lesson.title}
                  </span>
                  <span className="block text-[10px] text-stone-500 dark:text-stone-400 font-mono truncate">
                    {entry.lesson.mainLine.length} plies{entry.model ? ` · ${entry.model}` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteSavedLesson(entry.id)}
                  title={t.history.delete}
                  className="p-1 rounded text-stone-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      data-testid="ai-review-panel"
      className="flex-1 min-h-0 flex flex-col rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] overflow-hidden"
    >
      {/* 1. Compact Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-stone-200 dark:border-stone-800 bg-stone-50/90 dark:bg-[#1c1a17]">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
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
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold hover:bg-indigo-500/20 disabled:opacity-50 cursor-pointer"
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
                          ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 font-semibold'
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

      {/* 2. True Isolated Sub-Tab Bar */}
      {(hasReportContent || !generating) && (
        <div
          data-testid="ai-subtabs-bar"
          className="shrink-0 flex items-center gap-0.5 px-2 pt-1.5 border-b border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-[#1e1c19] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                    ? 'border-indigo-500 text-indigo-600 dark:text-indigo-300'
                    : 'border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`px-1 py-0.2 rounded-full font-mono text-[9px] leading-tight ${
                      active
                        ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-200'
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
        <div
          data-testid="active-move-bubble"
          className="shrink-0 mx-2.5 mt-2 rounded-xl border border-indigo-500/30 bg-indigo-50/70 dark:bg-[#191b24] px-2.5 py-2 space-y-1 shadow-xs"
        >
          {activeMoveDigest ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <MoveCategoryBadge compact category={activeMoveDigest.category} showLabel={false} />
                  <span className="font-mono font-extrabold text-xs shrink-0">
                    {activeMoveDigest.label}
                  </span>
                  <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400 shrink-0">
                    {activeMoveDigest.evalBefore}→{activeMoveDigest.evalAfter}
                  </span>
                  <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded bg-stone-200/80 dark:bg-stone-800 text-[9px] font-semibold text-stone-600 dark:text-stone-300 shrink-0">
                    {t.review.phases[activeMoveDigest.phase]}
                  </span>
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                    activeMoveAiNote
                      ? 'bg-indigo-600 text-white'
                      : 'bg-stone-300/80 dark:bg-stone-700 text-stone-700 dark:text-stone-200'
                  }`}
                >
                  {activeMoveAiNote ? 'IA' : 'Stockfish'}
                </span>
              </div>

              <div className={bubbleExpanded ? 'max-h-[140px] overflow-y-auto space-y-1' : 'space-y-0.5'}>
                <p
                  data-testid="active-move-bubble-text"
                  className={`text-[11px] text-stone-800 dark:text-stone-100 leading-snug ${
                    bubbleExpanded ? '' : 'line-clamp-2'
                  }`}
                >
                  {activeMoveAiNote?.contextNote ?? activeMoveLocalText}
                </p>
                {bubbleExpanded && activeMoveAiNote?.connectionToGame && (
                  <p className="text-[10px] text-indigo-700 dark:text-indigo-300 leading-snug">
                    ↳ {activeMoveAiNote.connectionToGame}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5 text-[10px]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBubbleExpanded((v) => !v)}
                    className="inline-flex items-center gap-0.5 font-semibold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
                  >
                    {bubbleExpanded ? (
                      <>
                        <ChevronUp className="w-3 h-3" />
                        {t.review.activeMoveBubble.collapse}
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3 h-3" />
                        {t.review.activeMoveBubble.expand}
                      </>
                    )}
                  </button>
                  {activeSubTab !== 'moves' && (
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('moves')}
                      className="inline-flex items-center gap-1 text-stone-600 dark:text-stone-300 hover:text-indigo-500 cursor-pointer"
                    >
                      <ListOrdered className="w-3 h-3" />
                      {t.review.activeMoveBubble.seeTimeline}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {!activeMoveAiNote && !readOnlyShared && aiConfigured && (
                    <button
                      type="button"
                      disabled={explainingPly === activeMoveDigest.ply}
                      onClick={() => void onExplainRoutineMove(activeMoveDigest)}
                      className="px-1.5 py-0.5 rounded border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-semibold hover:bg-indigo-500/20 disabled:opacity-50 cursor-pointer"
                    >
                      {explainingPly === activeMoveDigest.ply
                        ? t.review.aiReport.explainingMove
                        : t.review.aiReport.explainMoveContextBtn}
                    </button>
                  )}
                  {activeMoveReviewed && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenStudyLab({
                          topic: `${activeMoveDigest.label} — ${digest.opening?.name ?? t.review.activeMoveBubble.studyPositionLabel}`,
                          startingFen: activeMoveReviewed.fenBefore,
                          perspective: activeMoveDigest.color,
                          gameContextSummary,
                        })
                      }
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:border-indigo-500/50 font-semibold cursor-pointer"
                    >
                      <GraduationCap className="w-3 h-3 text-indigo-500" />
                      {t.review.activeMoveBubble.studyHere}
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <p className="text-stone-700 dark:text-stone-200 truncate">
                <strong className="mr-1">{t.review.startPos}:</strong>
                {digest.opening
                  ? `${digest.opening.eco} ${digest.opening.name}`
                  : (report?.headline ?? t.review.activeMoveBubble.startHint)}
              </p>
              <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-300 shrink-0">
                {t.review.activeMoveBubble.arrowHint}
              </span>
            </div>
          )}
        </div>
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
                className="shrink-0 px-2 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold cursor-pointer"
              >
                {t.review.aiReport.regenerateBtn}
              </button>
            )}
          </div>
        )}

        {generating && (
          <div
            data-testid="ai-review-progress"
            className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-indigo-700 dark:text-indigo-200">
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
                className="h-full bg-indigo-500 transition-all duration-300"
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
          <div data-testid="ai-section-study" className="space-y-4">
            {report && report.studyPlan.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  {t.review.aiReport.sections.studyPlan}
                </p>
                {report.studyPlan.map((item, idx) => (
                  <div
                    key={`${item.title}-${idx}`}
                    className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/50 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs">{item.title}</span>
                      <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold uppercase shrink-0">
                        {t.review.aiReport.focusAreas[item.focusArea]}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-600 dark:text-stone-300 leading-snug">
                      {item.reason}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenStudyLab({
                          topic: item.title,
                          perspective: digest.humanColor ?? 'both',
                          gameContextSummary: `${gameContextSummary} · ${item.reason}`,
                          autoGenerate: aiConfigured,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      <GraduationCap className="w-3.5 h-3.5" />
                      {t.review.studyLab.studyOnBoardBtn}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {studyLauncherSection}
          </div>
        )}

        {!hasReportContent && !generating && activeSubTab !== 'study' && (
          <div className="space-y-3">
            <p className="text-stone-600 dark:text-stone-300 leading-relaxed">
              {t.review.aiReport.subtitle}
            </p>

            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 p-3 space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                {t.review.aiReport.previewTitle}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                <div className="rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-2.5 py-1.5">
                  <span className="text-stone-500 dark:text-stone-400 block">
                    {t.review.aiReport.previewOpening}
                  </span>
                  <span className="font-semibold">
                    {digest.opening
                      ? `${digest.opening.eco} · ${digest.opening.name}`
                      : t.review.aiReport.previewNoOpening}
                  </span>
                </div>
                <div className="rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-2.5 py-1.5">
                  <span className="text-stone-500 dark:text-stone-400 block">
                    {t.review.aiReport.previewEndgame}
                  </span>
                  <span className="font-semibold">
                    {t.review.aiReport.endgameTypes[digest.endgameType]}
                  </span>
                </div>
                <div className="rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-2.5 py-1.5">
                  <span className="text-stone-500 dark:text-stone-400 block">
                    {t.review.aiReport.previewDeviation}
                  </span>
                  <span className="font-semibold font-mono">
                    {digest.openingDeviation?.deviationMoveLabel ?? '—'}
                  </span>
                </div>
                <div className="rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-2.5 py-1.5">
                  <span className="text-stone-500 dark:text-stone-400 block">
                    {t.review.aiReport.previewDecisiveCount}
                  </span>
                  <span className="font-semibold font-mono">{digest.decisiveMoments.length}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px]">
                <span className="px-2 py-0.5 rounded-full bg-stone-200/80 dark:bg-stone-800">
                  {t.review.filterWhite}: {formatCastlingSummary(digest.kingSafety.whiteCastledSide)}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-stone-200/80 dark:bg-stone-800">
                  {t.review.filterBlack}: {formatCastlingSummary(digest.kingSafety.blackCastledSide)}
                </span>
              </div>
            </div>

            {!readOnlyShared && (
              <div className="grid grid-cols-2 gap-1.5">
                {(['hybrid', 'full'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`ai-coverage-${mode}`}
                    onClick={() => onCoverageModeChange(mode)}
                    className={`rounded-lg border px-2 py-1.5 text-left transition cursor-pointer ${
                      coverageMode === mode
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-800 dark:text-indigo-200'
                        : 'border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/60 hover:bg-stone-100 dark:hover:bg-stone-800'
                    }`}
                  >
                    <span className="block text-[11px] font-bold">
                      {mode === 'hybrid'
                        ? t.review.aiReport.coverageHybrid
                        : t.review.aiReport.coverageFull}
                    </span>
                    <span className="block text-[10px] leading-snug text-stone-500 dark:text-stone-400 mt-0.5">
                      {mode === 'hybrid'
                        ? t.review.aiReport.coverageHybridHint
                        : t.review.aiReport.coverageFullHint}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {aiConfigured ? (
                <button
                  type="button"
                  data-testid="generate-holistic-ai-btn"
                  onClick={() => onGenerate(coverageMode)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  {t.review.aiReport.generateBtn}
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="configure-ai-from-panel-btn"
                  onClick={onOpenAiSettings}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  <Bot className="w-4 h-4 shrink-0" />
                  {t.review.aiReport.configureAiBtn}
                </button>
              )}
            </div>
          </div>
        )}

        {hasReportContent && report && activeSubTab === 'summary' && (
          <div data-testid="ai-section-summary" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span
                data-testid="ai-generated-badge"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold uppercase tracking-wider"
              >
                {t.review.aiReport.aiBadge}
              </span>
              {reportMeta && (
                <span className="text-[10px] font-mono text-stone-500 dark:text-stone-400">
                  {t.review.aiReport.basedOnStockfish.replace(
                    '{depth}',
                    String(reportMeta.reviewDepth),
                  )}{' '}
                  · {reportMeta.model}
                </span>
              )}
            </div>

            <h3 data-testid="ai-report-headline" className="text-sm font-extrabold leading-snug">
              {report.headline}
            </h3>

            {report.characterTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {report.characterTags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            <p className="text-xs text-stone-700 dark:text-stone-200 leading-relaxed">
              {report.executiveSummary}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                {
                  colorLabel: digest.whiteName,
                  acc: digest.accuracyWhite,
                  elo: digest.estimatedRatingWhite,
                  swatch: 'bg-stone-100 border-stone-400',
                  data: report.whiteAssessment,
                },
                {
                  colorLabel: digest.blackName,
                  acc: digest.accuracyBlack,
                  elo: digest.estimatedRatingBlack,
                  swatch: 'bg-stone-800 border-stone-500',
                  data: report.blackAssessment,
                },
              ].map((side) => (
                <div
                  key={side.colorLabel}
                  className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/60 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold min-w-0 truncate">
                      <span className={`w-2.5 h-2.5 rounded-xs border shrink-0 ${side.swatch}`} />
                      <span className="truncate">{side.colorLabel}</span>
                    </span>
                    <span className="font-mono font-bold text-[11px] shrink-0">
                      {side.acc}%{side.elo ? ` · ~${side.elo}` : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-700 dark:text-stone-300 leading-snug">
                    {side.data.summary}
                  </p>
                  {side.data.strength && (
                    <p className="text-[10px] text-emerald-700 dark:text-emerald-400 leading-snug">
                      <strong>{t.review.aiReport.sections.strength}:</strong> {side.data.strength}
                    </p>
                  )}
                  {side.data.weakness && (
                    <p className="text-[10px] text-rose-600 dark:text-rose-400 leading-snug">
                      <strong>{t.review.aiReport.sections.weakness}:</strong> {side.data.weakness}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {hasReportContent && report && activeSubTab === 'phases' && (
          <div data-testid="ai-section-phases" className="space-y-2.5">
            {digest.phases.map((seg) => {
              const aiPhase = report.phases.find((p) => p.phase === seg.phase);
              return (
                <div
                  key={`${seg.phase}-${seg.startPly}`}
                  className={`rounded-xl border border-stone-200 dark:border-stone-800 border-l-[3px] ${PHASE_ACCENT[seg.phase]} bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-1.5`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleJumpToPly(seg.startPly)}
                      className="inline-flex items-center gap-1.5 font-bold hover:text-indigo-500 cursor-pointer"
                    >
                      <Target className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{t.review.phases[seg.phase]}</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-200/80 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                        {t.review.aiReport.sections.movesRange} {seg.moveRangeLabel}
                      </span>
                    </button>
                    <span className="font-mono text-[11px] font-semibold">
                      {seg.accuracyWhite ?? '—'}% / {seg.accuracyBlack ?? '—'}%
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 text-[10px] text-stone-500 dark:text-stone-400 font-mono">
                    <span>
                      {formatScore(seg.evalAtStart)} → {formatScore(seg.evalAtEnd)}
                    </span>
                    {(seg.blunderWhite > 0 || seg.blunderBlack > 0) && (
                      <span className="text-rose-500">
                        ?? {seg.blunderWhite}/{seg.blunderBlack}
                      </span>
                    )}
                    {(seg.mistakeWhite > 0 || seg.mistakeBlack > 0) && (
                      <span className="text-amber-500">
                        ? {seg.mistakeWhite}/{seg.mistakeBlack}
                      </span>
                    )}
                    {seg.phase === 'opening' && digest.openingDeviation && (
                      <button
                        type="button"
                        onClick={() => handleJumpToPly(digest.openingDeviation!.deviationPly)}
                        className="text-amber-600 dark:text-amber-400 underline cursor-pointer"
                      >
                        {t.review.aiReport.previewDeviation}:{' '}
                        {digest.openingDeviation.deviationMoveLabel}
                      </button>
                    )}
                    {seg.phase === 'endgame' && digest.endgameType !== 'none' && (
                      <span className="text-sky-600 dark:text-sky-400">
                        {t.review.aiReport.endgameTypes[digest.endgameType]}
                      </span>
                    )}
                  </div>

                  {aiPhase && (
                    <div className="space-y-1 pt-0.5">
                      {aiPhase.verdict && (
                        <p className="text-[11px] font-semibold text-stone-800 dark:text-stone-100">
                          {aiPhase.verdict}
                        </p>
                      )}
                      <p className="text-[11px] text-stone-700 dark:text-stone-300 leading-relaxed">
                        {aiPhase.narrative}
                      </p>
                      {aiPhase.keyLesson && (
                        <p className="text-[10px] italic text-indigo-700 dark:text-indigo-300">
                          {t.review.aiReport.sections.keyLesson}: {aiPhase.keyLesson}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {hasReportContent && report && activeSubTab === 'decisive' && (
          <div data-testid="ai-section-decisive" className="space-y-2">
            {report.decisiveMoments.length === 0 ? (
              <p className="text-stone-500 dark:text-stone-400 py-4 text-center">
                {t.review.aiReport.noDecisiveHint}
              </p>
            ) : (
              report.decisiveMoments.map((dm) => {
                const moveInfo = moveByPly.get(dm.ply);
                const isSelected = activePly === dm.ply;
                return (
                  <button
                    key={`${dm.ply}-${dm.type}`}
                    type="button"
                    data-testid={`ai-decisive-ply-${dm.ply}`}
                    onClick={() => handleJumpToPly(dm.ply)}
                    className={`w-full text-left rounded-xl border p-3 space-y-1.5 transition cursor-pointer ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/40'
                        : 'border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 hover:bg-stone-100 dark:hover:bg-stone-800/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {moveInfo ? (
                          <MoveCategoryBadge compact category={moveInfo.category} showLabel={false} />
                        ) : (
                          <Zap className="w-3.5 h-3.5 text-amber-500" />
                        )}
                        <span className="font-mono font-bold text-xs">
                          {moveInfo?.label ?? `Ply ${dm.ply}`}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${DECISIVE_STYLE[dm.type]}`}
                        >
                          {t.review.aiReport.decisiveTypes[dm.type]}
                        </span>
                      </div>
                      {moveInfo && (
                        <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
                          {moveInfo.evalBefore} → {moveInfo.evalAfter}
                        </span>
                      )}
                    </div>
                    {dm.title && (
                      <p className="font-semibold text-xs text-stone-800 dark:text-stone-100">
                        {dm.title}
                      </p>
                    )}
                    <p className="text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed">
                      {dm.impact}
                    </p>
                    {(dm.betterIdea || moveInfo?.bestMoveSan) && (
                      <p className="text-[10px] text-emerald-700 dark:text-emerald-400">
                        <strong>{t.review.aiReport.sections.betterIdea}:</strong>{' '}
                        {dm.betterIdea ?? moveInfo?.bestMoveSan}
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        )}

        {hasReportContent && report && activeSubTab === 'moves' && (
          <div data-testid="ai-section-moves" className="space-y-2.5">
            <div className="flex items-center justify-end gap-1">
              {(['all', 'commented', 'critical'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTimelineFilter(f)}
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer ${
                    timelineFilter === f
                      ? 'bg-indigo-600 text-white'
                      : 'bg-stone-200/70 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                  }`}
                >
                  {t.review.aiReport.moveFilters[f]}
                </button>
              ))}
            </div>

            {groupedTimeline.map((group, gIdx) => (
              <div key={`${group.phase}-${gIdx}`} className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 px-1">
                  {t.review.phases[group.phase]}
                </div>
                <div className="space-y-1.5">
                  {group.moves.map((m) => {
                    const note = noteByPly.get(m.ply);
                    const rm = reviewedByPly.get(m.ply);
                    const localFallback = rm
                      ? buildLocalExplanation(rm, locale, review.opening)
                      : '';
                    const isActive = activePly === m.ply;
                    const visual = CATEGORY_VISUALS[m.category];
                    return (
                      <div
                        key={m.ply}
                        ref={(el) => {
                          if (el) {
                            timelineRowRefs.current.set(m.ply, el);
                          } else {
                            timelineRowRefs.current.delete(m.ply);
                          }
                        }}
                        data-testid={`ai-timeline-ply-${m.ply}`}
                        className={`rounded-xl border px-2.5 py-2 transition ${
                          isActive
                            ? 'border-indigo-500 bg-indigo-500/10'
                            : 'border-stone-200/80 dark:border-stone-800/80 bg-stone-50/50 dark:bg-stone-900/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleJumpToPly(m.ply)}
                            className="inline-flex items-center gap-1.5 font-mono font-bold text-[11px] hover:text-indigo-500 cursor-pointer"
                          >
                            <span className={`w-2 h-2 rounded-full shrink-0 ${visual.bgClass}`} />
                            <span>{m.label}</span>
                            <span className="text-[10px] font-sans font-semibold text-stone-500 dark:text-stone-400">
                              {t.review.categories[m.category]}
                            </span>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
                              {m.evalBefore}→{m.evalAfter}
                            </span>
                            {!note && !readOnlyShared && aiConfigured && (
                              <button
                                type="button"
                                disabled={explainingPly === m.ply}
                                onClick={() => void onExplainRoutineMove(m)}
                                className="text-[10px] px-1.5 py-0.5 rounded border border-indigo-500/35 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/10 disabled:opacity-50 cursor-pointer"
                              >
                                {explainingPly === m.ply
                                  ? t.review.aiReport.explainingMove
                                  : t.review.aiReport.explainMoveContextBtn}
                              </button>
                            )}
                          </div>
                        </div>
                        {note ? (
                          <div className="mt-1 space-y-0.5 text-[11px] leading-snug">
                            <p className="text-stone-800 dark:text-stone-100">{note.contextNote}</p>
                            {note.connectionToGame && (
                              <p className="text-[10px] text-indigo-700 dark:text-indigo-300">
                                ↳ {note.connectionToGame}
                              </p>
                            )}
                          </div>
                        ) : (
                          localFallback && (
                            <p className="mt-1 text-[10px] text-stone-500 dark:text-stone-400 leading-snug">
                              {localFallback}
                            </p>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {hasReportContent && report && activeSubTab === 'references' && (
          <div data-testid="ai-section-references" className="space-y-3">
            {(matchedRefs.openingPlan || report.references.openingNote) && (
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
                    {digest.opening
                      ? `${digest.opening.eco} · ${digest.opening.name}`
                      : locale === 'pt-BR'
                        ? matchedRefs.openingPlan?.familyNamePt
                        : matchedRefs.openingPlan?.familyNameEn}
                  </span>
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold uppercase">
                    <ShieldCheck className="w-2.5 h-2.5" />
                    {t.review.aiReport.curatedBadge}
                  </span>
                </div>
                {report.references.openingNote && (
                  <p className="text-[11px] text-stone-700 dark:text-stone-200 leading-relaxed">
                    {report.references.openingNote}
                  </p>
                )}
                {matchedRefs.openingPlan && (
                  <div className="space-y-0.5 text-[10px] text-stone-600 dark:text-stone-400">
                    <p>
                      <strong>{t.review.aiReport.sections.whitePlan}:</strong>{' '}
                      {locale === 'pt-BR'
                        ? matchedRefs.openingPlan.whitePlanPt
                        : matchedRefs.openingPlan.whitePlanEn}
                    </p>
                    <p>
                      <strong>{t.review.aiReport.sections.blackPlan}:</strong>{' '}
                      {locale === 'pt-BR'
                        ? matchedRefs.openingPlan.blackPlanPt
                        : matchedRefs.openingPlan.blackPlanEn}
                    </p>
                    <p>
                      <strong>{t.review.aiReport.sections.keyBreaks}:</strong>{' '}
                      <span className="font-mono">
                        {matchedRefs.openingPlan.keyBreaks.join(', ')}
                      </span>
                    </p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const eco = digest.opening?.eco ?? '';
                    const matchingPreset = studyPresets.find(
                      (p) => p.eco && eco && p.eco.slice(0, 2) === eco.slice(0, 2),
                    );
                    onOpenStudyLab({
                      topic: digest.opening?.name ?? 'Abertura da partida',
                      presetId: matchingPreset?.id,
                      perspective: digest.humanColor ?? 'both',
                      gameContextSummary,
                      autoGenerate: !matchingPreset && aiConfigured,
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer mt-1"
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  {t.review.studyLab.studyOpeningBtn}
                </button>
              </div>
            )}

            {report.references.techniques.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  {t.review.aiReport.sections.techniques}
                </p>
                {report.references.techniques.map((tech, idx) => (
                  <div
                    key={`${tech.id ?? tech.name}-${idx}`}
                    className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 p-2.5 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold text-[11px]">{tech.name}</span>
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                          tech.source === 'curated'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        {tech.source === 'curated' && <ShieldCheck className="w-2.5 h-2.5" />}
                        {tech.source === 'curated'
                          ? t.review.aiReport.curatedBadge
                          : t.review.aiReport.aiSuggestionBadge}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-600 dark:text-stone-300 leading-snug">
                      {tech.explanation}
                    </p>
                    {tech.relatedPlies.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {tech.relatedPlies.map((ply) => (
                          <button
                            key={ply}
                            type="button"
                            onClick={() => handleJumpToPly(ply)}
                            className="px-1.5 py-0.5 rounded bg-stone-200/80 dark:bg-stone-800 hover:bg-indigo-500/20 font-mono text-[10px] cursor-pointer"
                          >
                            {moveByPly.get(ply)?.label ?? `p${ply}`}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {report.references.historicalGames.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1">
                  <History className="w-3 h-3" />
                  {t.review.aiReport.sections.historicalGames}
                </p>
                {report.references.historicalGames.map((game, idx) => (
                  <div
                    key={`${game.id ?? game.title}-${idx}`}
                    className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 p-2.5 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold text-[11px]">{game.title}</span>
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                          game.source === 'curated'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        {game.source === 'curated' && <ShieldCheck className="w-2.5 h-2.5" />}
                        {game.source === 'curated'
                          ? t.review.aiReport.curatedBadge
                          : t.review.aiReport.aiSuggestionBadge}
                      </span>
                    </div>
                    {game.meta && (
                      <p className="text-[10px] font-mono text-stone-500 dark:text-stone-400">
                        {game.meta}
                      </p>
                    )}
                    <p className="text-[11px] text-stone-700 dark:text-stone-300 leading-snug">
                      {game.connection}
                    </p>
                    {game.takeaway && (
                      <p className="text-[10px] italic text-emerald-700 dark:text-emerald-400">
                        {t.review.aiReport.sections.takeaway}: {game.takeaway}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 5. Collapsible Q&A History Drawer */}
      {qaDrawerOpen && (followUps.length > 0 || questionBusy) && (
        <div
          data-testid="ai-qa-drawer"
          className="shrink-0 max-h-[200px] overflow-y-auto border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#191815] px-3 py-2 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              {t.review.aiReport.sections.qa} ({followUps.length})
            </span>
            <button
              type="button"
              onClick={() => setQaDrawerOpen(false)}
              className="text-[10px] font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
            >
              {t.review.activeMoveBubble.collapse}
            </button>
          </div>
          {followUps.map((item) => (
            <div
              key={item.id}
              data-testid="ai-followup-item"
              className="rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900/70 p-2 space-y-1 text-xs"
            >
              <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 dark:border-stone-800 pb-1">
                <p className="font-semibold text-[11px] leading-snug">{item.question}</p>
                {item.ply && item.moveLabel && (
                  <button
                    type="button"
                    onClick={() => handleJumpToPly(item.ply!)}
                    className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-200 dark:bg-stone-800 shrink-0 cursor-pointer"
                  >
                    {item.moveLabel}
                  </button>
                )}
              </div>
              {item.verifiedCandidate && (
                <p className="text-[10px] text-emerald-700 dark:text-emerald-300 font-medium">
                  {t.review.stockfishVerifiedLabel}:{' '}
                  <strong className="font-mono">{item.verifiedCandidate.san}</strong> (
                  {item.verifiedCandidate.evalText}) ·{' '}
                  <span className="font-mono text-stone-500 dark:text-stone-400">
                    {item.verifiedCandidate.lineSan.join(' ')}
                  </span>
                </p>
              )}
              <p className="text-[11px] text-stone-800 dark:text-stone-100 leading-relaxed">
                {item.aiText}
              </p>
            </div>
          ))}
          {questionBusy && (
            <p className="text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
              {t.review.aiReport.qaAsking}
            </p>
          )}
        </div>
      )}

      {/* 6. Compact Bottom Q&A Bar */}
      {!readOnlyShared && (
        <form
          data-testid="ai-question-form"
          onSubmit={(e) => void handleSubmitQuestion(e)}
          className="shrink-0 flex items-center gap-1.5 px-2.5 py-2 border-t border-stone-200 dark:border-stone-800 bg-stone-50/90 dark:bg-[#1c1a17]"
        >
          {followUps.length > 0 && (
            <button
              type="button"
              data-testid="ai-qa-drawer-toggle"
              onClick={() => setQaDrawerOpen((v) => !v)}
              title={t.review.aiReport.sections.qa}
              className={`h-8 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                qaDrawerOpen
                  ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                  : 'border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="font-mono">{followUps.length}</span>
            </button>
          )}
          <input
            type="text"
            data-testid="ai-question-input"
            value={questionInput}
            onChange={(e) => setQuestionInput(e.target.value)}
            placeholder={
              aiConfigured
                ? t.review.aiReport.qaPlaceholder
                : t.review.aiReport.configureAiBtn
            }
            disabled={!aiConfigured || questionBusy}
            className="flex-1 min-w-0 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs disabled:opacity-60"
          />
          <button
            type="submit"
            data-testid="ai-question-submit"
            disabled={!aiConfigured || questionBusy || !questionInput.trim()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.review.aiReport.qaSubmitBtn}</span>
          </button>
        </form>
      )}
    </div>
  );
}
