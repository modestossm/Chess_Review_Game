import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { applyMove, INITIAL_FEN, type PieceType, type Square } from '@chess/chess-core';
import type { NormalizedScore } from '@chess/engine-adapter';
import {
  convertUciPvToSan,
  formatScore,
  getStudyPresetById,
  scoreToWhiteWinPercent,
  type StudyLength,
  type StudyLesson,
  type StudyPerspective,
  type ValidatedStudyBranch,
  type ValidatedStudyStep,
} from '@chess/review-core';
import {
  AlertTriangle,
  Bot,
  ChevronLeft,
  ChevronRight,
  Cpu,
  GitBranch,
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
import { useI18n } from '../i18n/I18nContext';
import {
  askStudyPositionWithAi,
  generateStudyLessonWithAi,
  isAiConfigured,
  type AiCoachConfig,
} from '../services/aiCoach';
import { analyzeSinglePosition, resetEngineWorker } from '../services/engineService';
import { soundService } from '../services/sound';
import { saveStudyLesson } from '../services/storage';
import { ChessBoard, type BoardArrow } from './ChessBoard';
import { EvalBar } from './EvalBar';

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

interface StudyQaEntry {
  id: string;
  question: string;
  fen: string;
  answer: string;
  model: string;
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
  const [topicInput, setTopicInput] = useState<string>(request.topic);
  const [perspective, setPerspective] = useState<StudyPerspective>(
    request.perspective ?? 'both',
  );
  const [studyLength, setStudyLength] = useState<StudyLength>('essential');
  const [lesson, setLesson] = useState<StudyLesson | null>(() => {
    if (request.savedLesson) return request.savedLesson;
    if (request.presetId) return getStudyPresetById(request.presetId, locale);
    return null;
  });

  const [rightTab, setRightTab] = useState<StudyRightTab>('lesson');
  const [flipped, setFlipped] = useState<boolean>(request.perspective === 'b');
  const [stockfishEnabled, setStockfishEnabled] = useState<boolean>(isDesktop);

  // Navigation along main line or selected branch
  const [activeBranch, setActiveBranch] = useState<ValidatedStudyBranch | null>(null);
  const [stepIndex, setStepIndex] = useState<number>(0); // 0 = startingFen, 1..N = steps[i-1]
  const [autoPlaying, setAutoPlaying] = useState<boolean>(false);

  // Free exploration ("what if I play this?")
  const [freeHistory, setFreeHistory] = useState<
    Array<{ san: string; from: Square; to: Square; fenAfter: string }>
  >([]);

  // Live Stockfish readout
  const [engineScore, setEngineScore] = useState<NormalizedScore>({ type: 'cp', value: 0 });
  const [engineLines, setEngineLines] = useState<Array<{ evalText: string; pvSan: string[]; bestMoveUci?: string }>>([]);
  const [engineBusy, setEngineBusy] = useState<boolean>(false);

  // AI generation & Q&A state
  const [generating, setGenerating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [qaList, setQaList] = useState<StudyQaEntry[]>([]);
  const [questionInput, setQuestionInput] = useState<string>('');
  const [questionBusy, setQuestionBusy] = useState<boolean>(false);

  const genAbortRef = useRef<AbortController | null>(null);
  const engineAbortRef = useRef<AbortController | null>(null);
  const autoTriggeredRef = useRef<boolean>(false);

  const aiConfigured = isAiConfigured(aiConfig);

  const activeSteps: ValidatedStudyStep[] = useMemo(() => {
    if (activeBranch) {
      return activeBranch.steps;
    }
    return lesson?.mainLine ?? [];
  }, [activeBranch, lesson]);

  const currentLessonFen = useMemo(() => {
    if (!lesson) return request.startingFen ?? INITIAL_FEN;
    if (stepIndex <= 0) return activeBranch?.steps[0]?.fenBefore ?? lesson.startingFen;
    return activeSteps[stepIndex - 1]?.fenAfter ?? lesson.startingFen;
  }, [activeBranch, activeSteps, lesson, request.startingFen, stepIndex]);

  const displayedFen = useMemo(() => {
    if (freeHistory.length > 0) {
      return freeHistory[freeHistory.length - 1]!.fenAfter;
    }
    return currentLessonFen;
  }, [currentLessonFen, freeHistory]);

  const playedMovesSan = useMemo(() => {
    const lessonMoves =
      stepIndex > 0 ? activeSteps.slice(0, stepIndex).map((s) => s.san) : [];
    const freeMoves = freeHistory.map((m) => m.san);
    return [...lessonMoves, ...freeMoves];
  }, [activeSteps, freeHistory, stepIndex]);

  const currentStep: ValidatedStudyStep | null = useMemo(() => {
    if (freeHistory.length > 0 || stepIndex <= 0) return null;
    return activeSteps[stepIndex - 1] ?? null;
  }, [activeSteps, freeHistory.length, stepIndex]);

  const nextLessonStep: ValidatedStudyStep | null = useMemo(() => {
    if (freeHistory.length > 0) return null;
    return activeSteps[stepIndex] ?? null;
  }, [activeSteps, freeHistory.length, stepIndex]);

  const lastMoveHighlight = useMemo<BoardArrow | null>(() => {
    if (freeHistory.length > 0) {
      const last = freeHistory[freeHistory.length - 1]!;
      return { from: last.from, to: last.to };
    }
    if (currentStep) {
      return { from: currentStep.from, to: currentStep.to };
    }
    return null;
  }, [currentStep, freeHistory]);

  const hintArrow = useMemo<BoardArrow | null>(() => {
    if (freeHistory.length > 0 || !nextLessonStep) return null;
    return { from: nextLessonStep.from, to: nextLessonStep.to };
  }, [freeHistory.length, nextLessonStep]);

  const bestMoveArrow = useMemo<BoardArrow | null>(() => {
    if (!stockfishEnabled) return null;
    const uci = engineLines[0]?.bestMoveUci;
    if (!uci || uci.length < 4) return null;
    return { from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square };
  }, [engineLines, stockfishEnabled]);

  const generateWithAi = useCallback(
    async (customTopic?: string, customPerspective?: StudyPerspective, customLength?: StudyLength) => {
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
        const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
        setError(`${t.review.aiError}${detail}`);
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

  // Auto-generate when launched from Study Plan with autoGenerate flag.
  // Resetting autoTriggeredRef on cleanup ensures React StrictMode's dev double-mount
  // cleanly restarts instead of leaving the spinner stuck after aborting the 1st call.
  useEffect(() => {
    if (request.autoGenerate && !lesson && !autoTriggeredRef.current && aiConfigured) {
      autoTriggeredRef.current = true;
      void generateWithAi(request.topic, request.perspective ?? 'both', studyLength);
    }
    return () => {
      autoTriggeredRef.current = false;
      genAbortRef.current?.abort();
      genAbortRef.current = null;
      engineAbortRef.current?.abort();
    };
    // Run only once per mount for autoGenerate launch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard navigation & Escape to close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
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
  }, [activeSteps.length, onClose]);

  // Auto-play through lesson steps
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

  // Live Stockfish evaluation on displayed position when toggle is enabled
  useEffect(() => {
    if (!stockfishEnabled) {
      setEngineLines([]);
      setEngineBusy(false);
      return;
    }
    engineAbortRef.current?.abort();
    const controller = new AbortController();
    engineAbortRef.current = controller;
    setEngineBusy(true);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const analysis = await analyzeSinglePosition(displayedFen, {
            depth: 10,
            multiPv: 2,
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          const top = analysis.lines[0];
          if (top) {
            setEngineScore(top.score);
          }
          setEngineLines(
            analysis.lines.slice(0, 2).map((line) => ({
              evalText: formatScore(line.score),
              pvSan: convertUciPvToSan(displayedFen, line.pv, 5),
              bestMoveUci: line.bestMove || line.pv[0],
            })),
          );
        } catch (err) {
          if ((err as Error)?.name !== 'AbortError' && (err as Error)?.name !== 'EngineAbortedError') {
            resetEngineWorker();
          }
        } finally {
          if (!controller.signal.aborted) {
            setEngineBusy(false);
          }
        }
      })();
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [displayedFen, stockfishEnabled]);

  const handleBoardMove = (move: { from: Square; to: Square; promotion?: PieceType }) => {
    const applied = applyMove(displayedFen, move);
    if (!applied) return false;
    setAutoPlaying(false);
    soundService.playMove();

    // If user played the exact next lesson move while on the lesson line, advance cleanly!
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
      setQaList((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          question: q,
          fen: displayedFen,
          answer: res.text,
          model: res.model,
        },
      ]);
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setError(`${t.review.aiError}${detail}`);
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
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="study-board-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[1160px] h-[calc(100dvh-16px)] sm:h-[min(860px,calc(100dvh-32px))] rounded-2xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1a1815] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#22201d]">
          <div className="flex items-center gap-2 min-w-0">
            <GraduationCap className="w-4 h-4 text-indigo-500 shrink-0" />
            <span className="text-sm font-bold truncate">
              {lesson?.title ?? topicInput}
            </span>
            {lesson && (
              <span
                className={`hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                  lesson.source === 'curated'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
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
            {/* Perspective switcher */}
            <div className="hidden sm:inline-flex items-center rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 p-0.5 text-[11px]">
              {(['w', 'b', 'both'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handlePerspectiveChange(p)}
                  className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                    perspective === p
                      ? 'bg-indigo-600 text-white'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                >
                  {t.review.studyLab.perspectives[p]}
                </button>
              ))}
            </div>

            {/* Live Stockfish toggle */}
            <button
              type="button"
              data-testid="study-stockfish-toggle"
              onClick={() => setStockfishEnabled((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                stockfishEnabled
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300'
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
              className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: 2 columns on desktop, clean scroll stack on mobile */}
        <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,min(640px,calc(100dvh-160px)))_1fr] gap-2 lg:gap-4 p-2.5 sm:p-3.5 overflow-y-auto lg:overflow-hidden items-center lg:items-stretch">
          {/* Board column */}
          <div className="w-full max-w-[440px] lg:max-w-none flex flex-col gap-2 shrink-0 justify-center">
            <div className="w-full flex items-stretch gap-1.5">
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

            {/* Study Board Step Controls */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={stepIndex <= 0 && freeHistory.length === 0}
                  onClick={() => {
                    setAutoPlaying(false);
                    setFreeHistory([]);
                    setStepIndex(0);
                  }}
                  className="h-8 w-8 rounded-lg border border-stone-300 dark:border-stone-700 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 cursor-pointer"
                >
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor">
                    <rect x="2" y="3.5" width="1.8" height="9" rx="0.6" />
                    <path d="M9.2 3.8L4.8 8l4.4 4.2V3.8z" />
                    <path d="M13.8 3.8L9.4 8l4.4 4.2V3.8z" />
                  </svg>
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
                  className="h-8 w-8 rounded-lg border border-stone-300 dark:border-stone-700 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 cursor-pointer"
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
                  className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                >
                  {autoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span className="font-mono text-[11px]">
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
                  className="h-8 w-8 rounded-lg border border-stone-300 dark:border-stone-700 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 cursor-pointer"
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
                  className="h-8 w-8 rounded-lg border border-stone-300 dark:border-stone-700 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 cursor-pointer"
                >
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor">
                    <path d="M2.2 3.8L6.6 8l-4.4 4.2V3.8z" />
                    <path d="M6.8 3.8L11.2 8l-4.4 4.2V3.8z" />
                    <rect x="12.2" y="3.5" width="1.8" height="9" rx="0.6" />
                  </svg>
                </button>
              </div>

              <div className="flex items-center gap-1">
                {freeHistory.length > 0 && (
                  <button
                    type="button"
                    data-testid="study-back-to-lesson-btn"
                    onClick={() => setFreeHistory([])}
                    className="h-8 px-2.5 rounded-lg border border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t.review.studyLab.backToLine}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  title={t.play.flipBoard}
                  className="h-8 w-8 rounded-lg border border-stone-300 dark:border-stone-700 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {stockfishEnabled && (
              <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/70 px-2.5 py-1.5 text-[11px] font-mono space-y-0.5">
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
          <div className="w-full flex-1 min-h-0 flex flex-col rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-[#22201d] overflow-hidden">
            {/* Topic generator strip */}
            <div className="shrink-0 p-2.5 border-b border-stone-200 dark:border-stone-800 space-y-2 bg-white dark:bg-[#1c1a17]">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  data-testid="study-topic-input"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  placeholder={t.review.studyLab.topicPlaceholder}
                  className="flex-1 min-w-0 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-2.5 py-1.5 text-xs"
                />
                <select
                  value={studyLength}
                  onChange={(e) => setStudyLength(e.target.value as StudyLength)}
                  className="rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-1.5 py-1.5 text-[11px]"
                >
                  <option value="essential">{t.review.studyLab.lengths.essential}</option>
                  <option value="deep">{t.review.studyLab.lengths.deep}</option>
                </select>
                <button
                  type="button"
                  data-testid="study-generate-ai-btn"
                  disabled={generating || !topicInput.trim()}
                  onClick={() => void generateWithAi()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">
                    {generating ? t.review.studyLab.generating : t.review.studyLab.generateWithAi}
                  </span>
                </button>
              </div>

              {/* Clean isolated tabs */}
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-stone-100 dark:bg-stone-900 p-0.5">
                {(['lesson', 'plans', 'ask'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    data-testid={`study-tab-${tab}`}
                    onClick={() => setRightTab(tab)}
                    className={`py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                      rightTab === tab
                        ? 'bg-white dark:bg-[#2a2825] text-stone-900 dark:text-stone-50 shadow-xs'
                        : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                    }`}
                  >
                    {t.review.studyLab.tabs[tab]}
                  </button>
                ))}
              </div>
            </div>

            {/* Right tab content */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-xs">
              {error && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              {generating && (
                <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-3 flex items-center justify-between gap-2 text-indigo-700 dark:text-indigo-200 font-semibold">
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
                <div className="space-y-3">
                  {lesson.truncatedInvalidCount && lesson.truncatedInvalidCount > 0 ? (
                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] text-amber-800 dark:text-amber-200">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {t.review.studyLab.truncatedWarning.replace(
                          '{count}',
                          String(lesson.truncatedInvalidCount),
                        )}
                      </span>
                    </div>
                  ) : null}

                  {/* Active step coach bubble */}
                  <div
                    data-testid="study-step-bubble"
                    className="rounded-xl border border-indigo-500/35 bg-white dark:bg-[#191714] p-3 space-y-2 shadow-xs"
                  >
                    {freeHistory.length > 0 ? (
                      <>
                        <p className="font-bold text-amber-600 dark:text-amber-400">
                          {t.review.studyLab.exploringFreely}
                        </p>
                        <p className="font-mono text-[11px] text-stone-700 dark:text-stone-300">
                          {freeHistory.map((m) => m.san).join(' ')}
                        </p>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400">
                          {t.review.studyLab.freeExploreHint}
                        </p>
                      </>
                    ) : currentStep ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-extrabold">
                            {currentStep.moveNumber}
                            {currentStep.color === 'w' ? '.' : '...'} {currentStep.san}
                          </span>
                          {activeBranch && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                              <GitBranch className="w-3 h-3" />
                              {activeBranch.label}
                            </span>
                          )}
                        </div>
                        {currentStep.comment && (
                          <p className="text-stone-800 dark:text-stone-100 leading-relaxed">
                            {currentStep.comment}
                          </p>
                        )}
                        {currentStep.whiteIdea && (
                          <p className="text-[11px] text-stone-600 dark:text-stone-300">
                            <strong className="text-stone-900 dark:text-stone-100">
                              {t.review.aiReport.sections.whitePlan}:
                            </strong>{' '}
                            {currentStep.whiteIdea}
                          </p>
                        )}
                        {currentStep.blackIdea && (
                          <p className="text-[11px] text-stone-600 dark:text-stone-300">
                            <strong className="text-stone-900 dark:text-stone-100">
                              {t.review.aiReport.sections.blackPlan}:
                            </strong>{' '}
                            {currentStep.blackIdea}
                          </p>
                        )}
                        {currentStep.threat && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300">
                            <strong>{t.review.studyLab.threatLabel}:</strong> {currentStep.threat}
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        <p className="font-bold text-stone-900 dark:text-stone-100">
                          {t.review.studyLab.startTitle}
                        </p>
                        <p className="text-stone-600 dark:text-stone-300 leading-relaxed">
                          {lesson.overview || t.review.studyLab.pressNextHint}
                        </p>
                        {nextLessonStep && (
                          <p className="text-[11px] text-indigo-600 dark:text-indigo-300 font-semibold">
                            {t.review.studyLab.nextMoveLabel}:{' '}
                            <span className="font-mono">
                              {nextLessonStep.moveNumber}
                              {nextLessonStep.color === 'w' ? '.' : '...'} {nextLessonStep.san}
                            </span>
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  {/* Branch selector */}
                  {availableBranches.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1">
                        <GitBranch className="w-3 h-3" />
                        {t.review.studyLab.variationsLabel}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveBranch(null);
                            setFreeHistory([]);
                            setStepIndex(0);
                          }}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            !activeBranch
                              ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                              : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                          }`}
                        >
                          {t.review.studyLab.mainLineLabel}
                        </button>
                        {availableBranches.map(({ branch }) => (
                          <button
                            key={branch.id}
                            type="button"
                            onClick={() => {
                              setActiveBranch(branch);
                              setFreeHistory([]);
                              setStepIndex(1);
                            }}
                            className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                              activeBranch?.id === branch.id
                                ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                                : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                            }`}
                          >
                            {branch.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Clickable step chips */}
                  <div className="flex flex-wrap gap-1">
                    {activeSteps.map((step, idx) => {
                      const active = freeHistory.length === 0 && stepIndex === idx + 1;
                      return (
                        <button
                          key={`${step.plyOffset}-${step.san}`}
                          type="button"
                          onClick={() => {
                            setAutoPlaying(false);
                            setFreeHistory([]);
                            setStepIndex(idx + 1);
                          }}
                          className={`px-2 py-1 rounded-md font-mono text-[11px] font-semibold cursor-pointer transition ${
                            active
                              ? 'bg-indigo-600 text-white'
                              : 'bg-stone-200/80 dark:bg-stone-800 text-stone-800 dark:text-stone-100 hover:bg-indigo-500/20'
                          }`}
                        >
                          {step.color === 'w' ? `${step.moveNumber}. ` : ''}
                          {step.san}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {lesson && rightTab === 'plans' && (
                <div className="space-y-3">
                  {lesson.overview && (
                    <p className="text-stone-700 dark:text-stone-200 leading-relaxed">
                      {lesson.overview}
                    </p>
                  )}

                  {lesson.whitePlans.length > 0 && (
                    <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/50 p-2.5 space-y-1">
                      <p className="font-bold text-[11px] flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-stone-100 border border-stone-400" />
                        {t.review.aiReport.sections.whitePlan}
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-[11px] text-stone-700 dark:text-stone-300">
                        {lesson.whitePlans.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {lesson.blackPlans.length > 0 && (
                    <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/50 p-2.5 space-y-1">
                      <p className="font-bold text-[11px] flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-stone-800 border border-stone-500" />
                        {t.review.aiReport.sections.blackPlan}
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-[11px] text-stone-700 dark:text-stone-300">
                        {lesson.blackPlans.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {lesson.commonMistakes.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
                        {t.review.studyLab.commonMistakesTitle}
                      </p>
                      {lesson.commonMistakes.map((m, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-2 space-y-0.5 text-[11px]"
                        >
                          <p className="font-bold text-rose-700 dark:text-rose-300">
                            {m.moveLabel ?? m.san}
                          </p>
                          <p className="text-stone-700 dark:text-stone-300">{m.whyBad}</p>
                          {m.betterSan && (
                            <p className="text-[10px] text-emerald-700 dark:text-emerald-400">
                              <strong>{t.review.aiReport.sections.betterIdea}:</strong>{' '}
                              <span className="font-mono">{m.betterSan}</span>
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {rightTab === 'ask' && (
                <div className="space-y-2.5">
                  {lesson?.suggestedQuestions && lesson.suggestedQuestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {lesson.suggestedQuestions.map((sq, i) => (
                        <button
                          key={i}
                          type="button"
                          disabled={questionBusy}
                          onClick={() => void handleAskStudyQuestion(sq)}
                          className="px-2 py-1 rounded-lg border border-indigo-500/30 bg-indigo-500/5 hover:bg-indigo-500/15 text-[11px] text-left cursor-pointer disabled:opacity-50"
                        >
                          {sq}
                        </button>
                      ))}
                    </div>
                  )}

                  {qaList.length === 0 && !questionBusy && (
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {t.review.studyLab.askEmptyHint}
                    </p>
                  )}

                  {qaList.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900/60 p-2.5 space-y-1"
                    >
                      <p className="font-semibold text-[11px] border-b border-stone-200/80 dark:border-stone-800 pb-1">
                        {item.question}
                      </p>
                      <p className="text-[11px] text-stone-700 dark:text-stone-200 leading-relaxed">
                        {item.answer}
                      </p>
                    </div>
                  ))}

                  {questionBusy && (
                    <p className="text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                      {t.review.studyLab.askingPosition}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Bottom question bar */}
            <form
              onSubmit={handleSubmitForm}
              className="shrink-0 flex items-center gap-1.5 p-2 border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1c1a17]"
            >
              <input
                type="text"
                data-testid="study-question-input"
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                placeholder={t.review.studyLab.askPlaceholder}
                disabled={questionBusy}
                className="flex-1 min-w-0 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                data-testid="study-question-submit"
                disabled={questionBusy || !questionInput.trim()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
