import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { applyMove, INITIAL_FEN, type PieceType, type Square } from '@chess/chess-core';
import {
  getStudyPresetById,
  scoreToWhiteWinPercent,
  type StudyLength,
  type StudyLesson,
  type StudyPerspective,
  type ValidatedStudyBranch,
  type ValidatedStudyStep,
} from '@chess/review-core';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  GraduationCap,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  StudyAskTab,
  StudyLessonTab,
  StudyPlansTab,
  StudyStepNavBar,
  type StudyFreeMove,
  type StudyQaEntry,
} from '../features/study/StudyLessonTabs';
import { useStudyEngine } from '../features/study/useStudyEngine';
import { useI18n } from '../i18n/I18nContext';
import {
  askStudyPositionWithAi,
  generateStudyLessonWithAi,
  isAiConfigured,
  type AiCoachConfig,
} from '../services/aiCoach';
import { soundService } from '../services/sound';
import { saveStudyLesson } from '../services/storage';
import { formatAiError } from '../utils/chessDisplay';
import { ChessBoard, type BoardArrow } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { Modal, SegmentedControl } from './ui';

export interface StudyLabLaunchRequest {
  topic: string;
  presetId?: string;
  savedLesson?: StudyLesson;
  startingFen?: string;
  perspective?: StudyPerspective;
  gameContextSummary?: string;
  autoGenerate?: boolean;
}

interface StudyBoardModalProps {
  request: StudyLabLaunchRequest;
  aiConfig: AiCoachConfig;
  isDesktop: boolean;
  onOpenAiSettings: () => void;
  onLessonSaved?: () => void;
  onClose: () => void;
}

type StudyRightTab = 'lesson' | 'plans' | 'ask';

export function StudyBoardModal({
  request,
  aiConfig,
  isDesktop,
  onOpenAiSettings,
  onLessonSaved,
  onClose,
}: StudyBoardModalProps) {
  const { t, locale } = useI18n();
  const [topicInput, setTopicInput] = useState(request.topic);
  const [perspective, setPerspective] = useState<StudyPerspective>(request.perspective ?? 'both');
  const [studyLength, setStudyLength] = useState<StudyLength>('essential');
  const [lesson, setLesson] = useState<StudyLesson | null>(() => {
    if (request.savedLesson) return request.savedLesson;
    if (request.presetId) return getStudyPresetById(request.presetId, locale);
    return null;
  });

  const [rightTab, setRightTab] = useState<StudyRightTab>('lesson');
  const [flipped, setFlipped] = useState(request.perspective === 'b');
  const [stockfishEnabled, setStockfishEnabled] = useState(isDesktop);
  const [activeBranch, setActiveBranch] = useState<ValidatedStudyBranch | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [freeHistory, setFreeHistory] = useState<StudyFreeMove[]>([]);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qaList, setQaList] = useState<StudyQaEntry[]>([]);
  const [questionInput, setQuestionInput] = useState('');
  const [questionBusy, setQuestionBusy] = useState(false);

  const genAbortRef = useRef<AbortController | null>(null);
  const autoTriggeredRef = useRef(false);
  const aiConfigured = isAiConfigured(aiConfig);

  const activeSteps: ValidatedStudyStep[] = useMemo(
    () => (activeBranch ? activeBranch.steps : (lesson?.mainLine ?? [])),
    [activeBranch, lesson],
  );

  const currentLessonFen = useMemo(() => {
    if (!lesson) return request.startingFen ?? INITIAL_FEN;
    if (stepIndex <= 0) return activeBranch?.steps[0]?.fenBefore ?? lesson.startingFen;
    return activeSteps[stepIndex - 1]?.fenAfter ?? lesson.startingFen;
  }, [activeBranch, activeSteps, lesson, request.startingFen, stepIndex]);

  const displayedFen =
    freeHistory.length > 0 ? freeHistory[freeHistory.length - 1]!.fenAfter : currentLessonFen;

  const { engineScore, engineLines, engineBusy, bestMoveArrow } = useStudyEngine(
    displayedFen,
    stockfishEnabled,
  );

  const playedMovesSan = useMemo(() => {
    const lessonMoves = stepIndex > 0 ? activeSteps.slice(0, stepIndex).map((s) => s.san) : [];
    return [...lessonMoves, ...freeHistory.map((m) => m.san)];
  }, [activeSteps, freeHistory, stepIndex]);

  const currentStep =
    freeHistory.length === 0 && stepIndex > 0 ? (activeSteps[stepIndex - 1] ?? null) : null;
  const nextLessonStep = freeHistory.length === 0 ? (activeSteps[stepIndex] ?? null) : null;

  const lastMoveHighlight = useMemo<BoardArrow | null>(() => {
    if (freeHistory.length > 0) {
      const last = freeHistory[freeHistory.length - 1]!;
      return { from: last.from, to: last.to };
    }
    return currentStep ? { from: currentStep.from, to: currentStep.to } : null;
  }, [currentStep, freeHistory]);

  const hintArrow = useMemo<BoardArrow | null>(() => {
    if (freeHistory.length > 0 || !nextLessonStep) return null;
    return { from: nextLessonStep.from, to: nextLessonStep.to };
  }, [freeHistory.length, nextLessonStep]);

  const generateWithAi = useCallback(
    async (
      customTopic?: string,
      customPerspective?: StudyPerspective,
      customLength?: StudyLength,
    ) => {
      const topic = (customTopic ?? topicInput).trim();
      if (!topic) return;
      if (!isAiConfigured(aiConfig)) {
        onOpenAiSettings();
        return;
      }

      genAbortRef.current?.abort();
      const controller = new AbortController();
      genAbortRef.current = controller;

      const persp = customPerspective ?? perspective;
      const len = customLength ?? studyLength;
      setGenerating(true);
      setAutoPlaying(false);
      setError(null);
      setFreeHistory([]);
      setActiveBranch(null);

      try {
        const res = await generateStudyLessonWithAi(
          {
            topic,
            perspective: persp,
            length: len,
            startingFen: request.startingFen ?? INITIAL_FEN,
            gameContextSummary: request.gameContextSummary,
            locale,
            tone: aiConfig.tone,
          },
          aiConfig,
          controller.signal,
        );
        if (controller.signal.aborted) return;

        setLesson(res.lesson);
        setStepIndex(0);
        setRightTab('lesson');
        if (persp === 'b') setFlipped(true);
        if (persp === 'w') setFlipped(false);

        await saveStudyLesson({
          id: res.lesson.id,
          lesson: res.lesson,
          model: res.model,
          provider: res.provider,
          locale,
          createdAt: new Date().toISOString(),
        });
        onLessonSaved?.();
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setError(formatAiError(err, t.review.aiError));
      } finally {
        if (genAbortRef.current === controller) {
          genAbortRef.current = null;
          setGenerating(false);
        }
      }
    },
    [
      aiConfig,
      locale,
      onLessonSaved,
      onOpenAiSettings,
      perspective,
      request.gameContextSummary,
      request.startingFen,
      studyLength,
      t.review.aiError,
      topicInput,
    ],
  );

  useEffect(() => {
    if (request.autoGenerate && !lesson && !autoTriggeredRef.current && aiConfigured) {
      autoTriggeredRef.current = true;
      void generateWithAi(request.topic, request.perspective ?? 'both', studyLength);
    }
    return () => {
      autoTriggeredRef.current = false;
      genAbortRef.current?.abort();
      genAbortRef.current = null;
    };
    // Run once on mount for autoGenerate launch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        setAutoPlaying(false);
        setFreeHistory([]);
        setStepIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight') {
        setAutoPlaying(false);
        setFreeHistory([]);
        setStepIndex((i) => Math.min(activeSteps.length, i + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSteps.length]);

  useEffect(() => {
    if (!autoPlaying) return;
    if (freeHistory.length > 0 || stepIndex >= activeSteps.length) {
      setAutoPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setStepIndex((prev) => {
        const next = Math.min(activeSteps.length, prev + 1);
        if (next > prev) soundService.playMove();
        return next;
      });
    }, 1400);
    return () => clearTimeout(timer);
  }, [activeSteps.length, autoPlaying, freeHistory.length, stepIndex]);

  const handleBoardMove = (move: { from: Square; to: Square; promotion?: PieceType }) => {
    const applied = applyMove(displayedFen, move);
    if (!applied) return false;
    setAutoPlaying(false);
    soundService.playMove();

    if (freeHistory.length === 0 && nextLessonStep && applied.move.uci === nextLessonStep.uci) {
      setStepIndex((i) => i + 1);
      return true;
    }

    setFreeHistory((prev) => [
      ...prev,
      {
        san: applied.move.san,
        from: applied.move.from,
        to: applied.move.to,
        fenAfter: applied.fenAfter,
      },
    ]);
    return true;
  };

  const handleAskStudyQuestion = async (question: string) => {
    const q = question.trim();
    if (!q || questionBusy) return;
    if (!aiConfigured) {
      onOpenAiSettings();
      return;
    }

    setQuestionInput('');
    setQuestionBusy(true);
    setError(null);
    setRightTab('ask');

    try {
      const res = await askStudyPositionWithAi(
        {
          topic: lesson?.title ?? topicInput,
          fen: displayedFen,
          playedMovesSan,
          perspective,
          question: q,
          engineLines: engineLines.map((l) => ({ evalText: l.evalText, pvSan: l.pvSan })),
          locale,
          tone: aiConfig.tone,
        },
        aiConfig,
      );
      const posMoveLabel =
        freeHistory.length > 0
          ? freeHistory[freeHistory.length - 1]!.san
          : currentStep
            ? `${currentStep.moveNumber}${currentStep.color === 'w' ? '.' : '...'} ${currentStep.san}`
            : undefined;
      setQaList((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          question: q,
          fen: displayedFen,
          moveLabel: posMoveLabel,
          answer: res.text,
          model: res.model,
        },
      ]);
    } catch (err) {
      setError(formatAiError(err, t.review.aiError));
    } finally {
      setQuestionBusy(false);
    }
  };

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault();
    void handleAskStudyQuestion(questionInput);
  };

  const handlePerspectiveChange = (next: StudyPerspective) => {
    setPerspective(next);
    if (next === 'b') setFlipped(true);
    if (next === 'w') setFlipped(false);
  };

  const availableBranches = useMemo(() => {
    if (!lesson) return [];
    const list: Array<{ branch: ValidatedStudyBranch; atStepIdx: number }> = [];
    lesson.mainLine.forEach((step, idx) => {
      for (const alt of step.alternatives) {
        list.push({ branch: alt, atStepIdx: idx });
      }
    });
    return list;
  }, [lesson]);

  return (
    <Modal
      open
      onClose={onClose}
      size="full"
      showCloseButton={false}
      testId="study-board-modal"
      bodyClassName="p-0 flex flex-col overflow-hidden"
    >
      {/* Top bar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-line-subtle bg-surface-subtle">
        <div className="flex items-center gap-2 min-w-0">
          <GraduationCap className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="text-sm font-semibold truncate">{lesson?.title ?? topicInput}</span>
          {lesson && (
            <span
              className={`hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold uppercase shrink-0 ${
                lesson.source === 'curated'
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'bg-surface-inset text-stone-700 dark:text-stone-300'
              }`}
            >
              {lesson.source === 'curated' && <ShieldCheck className="w-3 h-3" />}
              {lesson.source === 'curated'
                ? t.review.aiReport.curatedBadge
                : t.review.aiReport.aiBadge}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <SegmentedControl
            size="xs"
            accent="emerald"
            value={perspective}
            onChange={handlePerspectiveChange}
            options={(['w', 'b', 'both'] as const).map((p) => ({
              value: p,
              label: t.review.studyLab.perspectives[p],
            }))}
          />

          <button
            type="button"
            data-testid="study-stockfish-toggle"
            onClick={() => setStockfishEnabled((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
              stockfishEnabled
                ? 'border-emerald-600/45 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-line-strong bg-surface-card hover:bg-surface-inset text-stone-600 dark:text-stone-300'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Stockfish</span>
          </button>

          <button
            type="button"
            aria-label={t.review.studyLab.close}
            data-testid="study-modal-close-btn"
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center border border-line-subtle text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-surface-inset transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,min(640px,calc(100dvh-160px)))_1fr] gap-2 lg:gap-4 p-0 sm:p-3.5 overflow-y-auto lg:overflow-hidden items-center lg:items-stretch">
        <div className="w-full max-w-[440px] lg:max-w-none flex flex-col gap-2 shrink-0 justify-center">
          <div className="w-full flex items-stretch gap-1 sm:gap-1.5">
            {stockfishEnabled && (
              <EvalBar
                score={engineScore}
                whiteWinPercent={scoreToWhiteWinPercent(engineScore)}
                flipped={flipped}
              />
            )}
            <div className="flex-1 min-w-0">
              <ChessBoard
                fen={displayedFen}
                flipped={flipped}
                interactive
                allowedColor="both"
                allowDrawing
                lastMove={lastMoveHighlight}
                hintArrow={hintArrow}
                bestMoveArrow={bestMoveArrow}
                onMove={handleBoardMove}
                promotionPromptLabel={t.play.choosePromotion}
              />
            </div>
          </div>

          <div className="px-2.5 sm:px-0 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={stepIndex <= 0 && freeHistory.length === 0}
                onClick={() => {
                  setAutoPlaying(false);
                  setFreeHistory([]);
                  setStepIndex(0);
                }}
                className="h-8 w-8 rounded-lg border border-line-strong bg-surface-card flex items-center justify-center hover:bg-surface-inset disabled:opacity-35 transition-colors cursor-pointer"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={stepIndex <= 0 && freeHistory.length === 0}
                onClick={() => {
                  setAutoPlaying(false);
                  if (freeHistory.length > 0) {
                    setFreeHistory((h) => h.slice(0, -1));
                  } else {
                    setStepIndex((i) => Math.max(0, i - 1));
                  }
                }}
                className="h-8 w-8 rounded-lg border border-line-strong bg-surface-card flex items-center justify-center hover:bg-surface-inset disabled:opacity-35 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={activeSteps.length === 0 || freeHistory.length > 0}
                onClick={() => {
                  if (stepIndex >= activeSteps.length) setStepIndex(0);
                  setAutoPlaying((p) => !p);
                }}
                title={autoPlaying ? t.review.studyLab.pause : t.review.studyLab.autoPlay}
                className="h-8 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 transition-colors cursor-pointer"
              >
                {autoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span className="font-mono text-[11px] tabular-nums">
                  {stepIndex}/{activeSteps.length}
                </span>
              </button>
              <button
                type="button"
                disabled={stepIndex >= activeSteps.length || freeHistory.length > 0}
                onClick={() => {
                  setAutoPlaying(false);
                  setStepIndex((i) => Math.min(activeSteps.length, i + 1));
                }}
                className="h-8 w-8 rounded-lg border border-line-strong bg-surface-card flex items-center justify-center hover:bg-surface-inset disabled:opacity-35 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={stepIndex >= activeSteps.length || freeHistory.length > 0}
                onClick={() => {
                  setAutoPlaying(false);
                  setStepIndex(activeSteps.length);
                }}
                className="h-8 w-8 rounded-lg border border-line-strong bg-surface-card flex items-center justify-center hover:bg-surface-inset disabled:opacity-35 transition-colors cursor-pointer"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              {freeHistory.length > 0 && (
                <button
                  type="button"
                  data-testid="study-back-to-lesson-btn"
                  onClick={() => setFreeHistory([])}
                  className="h-8 px-2.5 rounded-lg border border-amber-500/45 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t.review.studyLab.backToLine}
                </button>
              )}
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                title={t.play.flipBoard}
                className="h-8 w-8 rounded-lg border border-line-strong bg-surface-card flex items-center justify-center hover:bg-surface-inset transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {stockfishEnabled && (
            <div className="mx-2.5 sm:mx-0 rounded-md border border-line-subtle bg-surface-subtle px-2.5 py-1.5 text-[11px] font-mono space-y-0.5">
              {engineBusy && engineLines.length === 0 ? (
                <span className="text-stone-500">Stockfish...</span>
              ) : (
                engineLines.map((line, i) => (
                  <div key={i} className="flex items-center gap-2 truncate">
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                      {line.evalText}
                    </span>
                    <span className="text-stone-700 dark:text-stone-300 truncate">
                      {line.pvSan.join(' ')}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right didactic panel */}
        <div className="w-full flex-1 min-h-0 flex flex-col sm:rounded-xl border-t sm:border border-line-subtle bg-surface-card overflow-hidden">
          <div className="shrink-0 p-2.5 border-b border-line-subtle space-y-2 bg-surface-subtle">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                data-testid="study-topic-input"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder={t.review.studyLab.topicPlaceholder}
                className="flex-1 min-w-0 rounded-lg border border-line-strong bg-surface-card px-2.5 py-1.5 text-xs"
              />
              <select
                value={studyLength}
                onChange={(e) => setStudyLength(e.target.value as StudyLength)}
                className="rounded-lg border border-line-strong bg-surface-card px-1.5 py-1.5 text-[11px]"
              >
                <option value="essential">{t.review.studyLab.lengths.essential}</option>
                <option value="deep">{t.review.studyLab.lengths.deep}</option>
              </select>
              <button
                type="button"
                data-testid="study-generate-ai-btn"
                disabled={generating || !topicInput.trim()}
                onClick={() => void generateWithAi()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer shrink-0"
              >
                <Sparkles className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {generating ? t.review.studyLab.generating : t.review.studyLab.generateWithAi}
                </span>
              </button>
            </div>

            <SegmentedControl
              fullWidth
              size="xs"
              value={rightTab}
              onChange={setRightTab}
              options={(['lesson', 'plans', 'ask'] as const).map((tab) => ({
                value: tab,
                label: t.review.studyLab.tabs[tab],
                testId: `study-tab-${tab}`,
              }))}
            />
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-xs">
            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {generating && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-200 font-semibold">
                <div className="flex items-center gap-2 min-w-0">
                  <Bot className="w-4 h-4 animate-pulse shrink-0" />
                  <span>{t.review.studyLab.generatingHint}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    genAbortRef.current?.abort();
                    genAbortRef.current = null;
                    setGenerating(false);
                  }}
                  className="text-[11px] underline text-stone-600 dark:text-stone-300 cursor-pointer shrink-0"
                >
                  {t.review.aiReport.cancelBtn}
                </button>
              </div>
            )}

            {!lesson && !generating && (
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/50 p-3 space-y-2 text-stone-600 dark:text-stone-300">
                <p className="leading-relaxed">{t.review.studyLab.emptyHint}</p>
                {!aiConfigured && (
                  <button
                    type="button"
                    onClick={onOpenAiSettings}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    {t.review.aiReport.configureAiBtn}
                  </button>
                )}
              </div>
            )}

            {lesson && rightTab === 'lesson' && (
              <StudyLessonTab
                lesson={lesson}
                activeBranch={activeBranch}
                availableBranches={availableBranches}
                activeSteps={activeSteps}
                stepIndex={stepIndex}
                currentStep={currentStep}
                nextLessonStep={nextLessonStep}
                freeHistory={freeHistory}
                onSelectMainLine={() => {
                  setActiveBranch(null);
                  setFreeHistory([]);
                  setStepIndex(0);
                }}
                onSelectBranch={(branch) => {
                  setActiveBranch(branch);
                  setFreeHistory([]);
                  setStepIndex(1);
                }}
                onSelectStepIndex={(idx) => {
                  setAutoPlaying(false);
                  setFreeHistory([]);
                  setStepIndex(idx);
                }}
              />
            )}

            {lesson && rightTab === 'plans' && <StudyPlansTab lesson={lesson} />}

            {rightTab === 'ask' && (
              <StudyAskTab
                suggestedQuestions={lesson?.suggestedQuestions}
                qaList={qaList}
                questionBusy={questionBusy}
                onAskQuestion={(q) => void handleAskStudyQuestion(q)}
              />
            )}
          </div>

          {lesson && rightTab === 'lesson' && activeSteps.length > 0 && (
            <StudyStepNavBar
              stepIndex={stepIndex}
              totalSteps={activeSteps.length}
              freeHistoryLength={freeHistory.length}
              nextLessonStep={nextLessonStep}
              onPrevStep={() => {
                setAutoPlaying(false);
                if (freeHistory.length > 0) {
                  setFreeHistory((h) => h.slice(0, -1));
                } else {
                  setStepIndex((i) => Math.max(0, i - 1));
                }
              }}
              onNextStep={() => {
                setAutoPlaying(false);
                setStepIndex((i) => {
                  const next = Math.min(activeSteps.length, i + 1);
                  if (next > i) soundService.playMove();
                  return next;
                });
              }}
              onRestart={() => {
                setAutoPlaying(false);
                setFreeHistory([]);
                setStepIndex(0);
              }}
            />
          )}

          <form
            onSubmit={handleSubmitForm}
            className="shrink-0 flex items-center gap-1.5 p-2 border-t border-line-subtle bg-surface-subtle"
          >
            <input
              type="text"
              data-testid="study-question-input"
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              placeholder={t.review.studyLab.askPlaceholder}
              disabled={questionBusy}
              className="flex-1 min-w-0 rounded-lg border border-line-strong bg-surface-card px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              data-testid="study-question-submit"
              disabled={questionBusy || !questionInput.trim()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-40 transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>
    </Modal>
  );
}
