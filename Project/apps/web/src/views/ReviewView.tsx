import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_FEN,
  applyMove,
  getBoardPosition,
  getCapturedPiecesFromMoves,
  type Color,
  type PieceType,
  type Square,
} from '@chess/chess-core';
import {
  buildHolisticGameDigest,
  buildLocalExplanation,
  classifyMove,
  convertUciPvToSan,
  evaluateAlternativeAttempt,
  exportAnnotatedPgn,
  formatScore,
  getTerminalPositionScore,
  matchGameReferences,
  scoreToWhiteWinPercent,
  type BasicGameReview,
  type CompactMoveDigest,
  type MoveCategory,
  type RetryAttemptEvaluation,
  type ReviewedMove,
} from '@chess/review-core';
import type { NormalizedScore } from '@chess/engine-adapter';
import {
  BarChart3,
  Bot,
  Download,
  ListOrdered,
  RefreshCw,
  RotateCcw,
  Settings,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { AIConfigModal } from '../components/AIConfigModal';
import { AiReviewPanel } from '../components/AiReviewPanel';
import { StudyBoardModal, type StudyLabLaunchRequest } from '../components/StudyBoardModal';
import { ChessBoard, type BoardArrow } from '../components/ChessBoard';
import { EvalBar } from '../components/EvalBar';
import { EvalChart } from '../components/EvalChart';
import { CATEGORY_VISUALS } from '../components/categoryVisuals';
import { MoveList } from '../components/MoveList';
import { ReviewActionDock } from '../components/ReviewActionDock';
import { ReviewNavBar } from '../components/ReviewNavBar';
import {
  MoveCategoryBadge,
  ReviewStatsCard,
  type ReviewCategoryFilter,
} from '../components/ReviewStatsCard';
import { useAuth } from '../contexts/AuthContext';
import { usePlayerAvatar } from '../contexts/PlayerAvatarContext';
import { useI18n } from '../i18n/I18nContext';
import { apiClient } from '../services/apiClient';
import { getBotAvatarUrl } from '../services/playerAvatar';
import {
  explainMoveInGameContext,
  extractCandidateMoveFromQuestion,
  formatHolisticReportAsMarkdown,
  generateHolisticGameReview,
  isAiConfigured,
  loadAiConfig,
  type AiCoachConfig,
  type HolisticAiReport,
  type HolisticCoverageMode,
  type HolisticFollowUpItem,
  type HolisticProgressEvent,
  type SharedHolisticAiReport,
} from '../services/aiCoach';
import {
  REVIEW_DEPTH_PRESETS,
  analyzeSinglePosition,
  depthToPreset,
  resetEngineWorker,
  runBasicGameReview,
  type ReviewDepthPreset,
} from '../services/engineService';
import { soundService } from '../services/sound';
import {
  getLatestHolisticReportForGame,
  saveCachedHolisticReport,
  updateGameReview,
  updateGameSyncMeta,
  type CachedHolisticAiReport,
  type StoredGame,
} from '../services/storage';
import { fetchRemoteReviewIfNeeded, syncReviewSaved } from '../services/syncService';

interface ReviewViewProps {
  game: StoredGame;
  readOnlyShared?: boolean;
  onGameUpdated: (updated: StoredGame) => void;
}

interface SequencePlaybackState {
  pvUci: string[];
  stepIndex: number;
  fen: string;
  lastMove: BoardArrow | null;
}

function parseUciArrow(uci: string | null): BoardArrow | null {
  if (!uci || uci.length < 4) {
    return null;
  }
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
  };
}

function buildHolisticReportKey(
  gameId: string,
  review: BasicGameReview,
  config: AiCoachConfig,
  locale: 'pt-BR' | 'en',
  coverageMode: HolisticCoverageMode,
): string {
  return `${gameId}:${review.analyzedAt}:D${review.depth}:${config.provider}:${config.model}:${config.tone}:${config.reasoningEffort ?? 'auto'}:${locale}:${coverageMode}`;
}

export function ReviewView({ game, readOnlyShared = false, onGameUpdated }: ReviewViewProps) {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { playerAvatarUrl } = usePlayerAvatar();
  const [shareCopied, setShareCopied] = useState<boolean>(false);
  const [shareBusy, setShareBusy] = useState<boolean>(false);
  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);
  const [includeAiInShare, setIncludeAiInShare] = useState<boolean>(false);
  const [reviewTab, setReviewTab] = useState<'standard' | 'ai'>('standard');
  const [mobileBoardCollapsed, setMobileBoardCollapsed] = useState<boolean>(false);
  const [studyLabRequest, setStudyLabRequest] = useState<StudyLabLaunchRequest | null>(null);
  const [studyLessonsRefreshKey, setStudyLessonsRefreshKey] = useState<number>(0);

  const [review, setReview] = useState<BasicGameReview | undefined>(game.review);
  const [depthPreset, setDepthPreset] = useState<ReviewDepthPreset>(() =>
    depthToPreset(game.review?.depth ?? 8),
  );
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: game.moves.length + 1,
  });

  // Always start review at the beginning of the game (ply 0)
  const [activePly, setActivePly] = useState<number>(0);
  const [flipped, setFlipped] = useState<boolean>(game.humanColor === 'b');
  const [movesModalOpen, setMovesModalOpen] = useState<boolean>(false);
  const [statsModalOpen, setStatsModalOpen] = useState<boolean>(false);
  const [analysisSettingsOpen, setAnalysisSettingsOpen] = useState<boolean>(false);
  const [categoryFilter, setCategoryFilter] = useState<ReviewCategoryFilter | null>(null);
  const [isDesktopReview, setIsDesktopReview] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true,
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => {
      setIsDesktopReview(e.matches);
      if (e.matches) {
        setStatsModalOpen(false);
      }
    };
    setIsDesktopReview(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!statsModalOpen) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStatsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [statsModalOpen]);

  // "Retry alternative" mode state
  const [retryTarget, setRetryTarget] = useState<ReviewedMove | null>(null);
  const [retryFen, setRetryFen] = useState<string | null>(null);
  const [retryLastMove, setRetryLastMove] = useState<BoardArrow | null>(null);
  const [retryBusy, setRetryBusy] = useState<boolean>(false);
  const [retryBotThinking, setRetryBotThinking] = useState<boolean>(false);
  const [retryEval, setRetryEval] = useState<RetryAttemptEvaluation | null>(null);
  const [retryPlayedSan, setRetryPlayedSan] = useState<string | null>(null);
  const [retryLine, setRetryLine] = useState<
    Array<{ ply: number; moveNumber: number; color: Color; san: string }>
  >([]);
  const [retryCurrentScore, setRetryCurrentScore] = useState<NormalizedScore | null>(null);

  // "Show sequence" PV playback state
  const [sequencePlayback, setSequencePlayback] = useState<SequencePlaybackState | null>(null);

  // Client-side holistic AI Review state
  const [aiConfig, setAiConfig] = useState<AiCoachConfig>(() => loadAiConfig());
  const [aiModalOpen, setAiModalOpen] = useState<boolean>(false);
  const [coverageMode, setCoverageMode] = useState<HolisticCoverageMode>('hybrid');
  const [cachedReportEntry, setCachedReportEntry] = useState<CachedHolisticAiReport | null>(null);
  const [aiGenerating, setAiGenerating] = useState<boolean>(false);
  const [aiProgress, setAiProgress] = useState<HolisticProgressEvent | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [explainingPly, setExplainingPly] = useState<number | null>(null);
  const [questionBusy, setQuestionBusy] = useState<boolean>(false);
  const [markdownCopied, setMarkdownCopied] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const retryAbortRef = useRef<AbortController | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const prevSoundPlyRef = useRef<number>(0);

  const depthConfig = REVIEW_DEPTH_PRESETS[depthPreset];

  const startAnalysis = useCallback(
    async (preset: ReviewDepthPreset) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setAnalyzing(true);
      setProgress({ done: 0, total: game.moves.length + 1 });

      const { depth, multiPv } = REVIEW_DEPTH_PRESETS[preset];
      const whiteElo =
        game.mode === 'bot' && game.humanColor === 'b' ? game.botElo : undefined;
      const blackElo =
        game.mode === 'bot' && game.humanColor === 'w' ? game.botElo : undefined;

      try {
        const result = await runBasicGameReview(game.moves, game.startingFen, {
          depth,
          multiPv,
          whiteElo,
          blackElo,
          onProgress: (done, total) => setProgress({ done, total }),
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          return;
        }
        setReview(result);
        setCategoryFilter(null);
        await updateGameReview(game.id, result);
        if (user && !readOnlyShared) {
          const synced = await syncReviewSaved(game.id, result);
          onGameUpdated(synced ?? { ...game, review: result, reviewStatus: 'completed' });
        } else {
          onGameUpdated({ ...game, review: result });
        }
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError' && (err as Error)?.name !== 'EngineAbortedError') {
          resetEngineWorker();
        }
      } finally {
        if (!controller.signal.aborted) {
          setAnalyzing(false);
        }
      }
    },
    [game, onGameUpdated, readOnlyShared, user],
  );

  useEffect(() => {
    retryAbortRef.current?.abort();
    setReview(game.review);
    setDepthPreset(depthToPreset(game.review?.depth ?? 8));
    setActivePly(0);
    setCategoryFilter(null);
    prevSoundPlyRef.current = 0;
    setMovesModalOpen(false);
    setRetryTarget(null);
    setRetryFen(null);
    setRetryLastMove(null);
    setRetryBusy(false);
    setRetryBotThinking(false);
    setRetryEval(null);
    setRetryPlayedSan(null);
    setRetryLine([]);
    setRetryCurrentScore(null);
    aiAbortRef.current?.abort();
    setSequencePlayback(null);
    setAiError(null);
    setAiGenerating(false);
    setAiProgress(null);
    setExplainingPly(null);
    setQuestionBusy(false);
    setMobileBoardCollapsed(false);
    setReviewTab('standard');
    setShareModalOpen(false);
    setIncludeAiInShare(false);
    setStudyLabRequest(null);
  }, [game.id, game.moves.length, game.review]);

  useEffect(() => {
    let active = true;
    if (!game.review && game.moves.length > 0 && !readOnlyShared) {
      if (user && game.remoteId) {
        void (async () => {
          const remote = await fetchRemoteReviewIfNeeded(game);
          if (!active) return;
          if (remote) {
            setReview(remote.review);
            setDepthPreset(depthToPreset(remote.review.depth));
            onGameUpdated({
              ...game,
              review: remote.review,
              reviewStatus: 'completed',
              shareId: remote.shareId,
              isShared: remote.isShared,
            });
          } else {
            void startAnalysis(depthPreset);
          }
        })();
      } else {
        void startAnalysis(depthPreset);
      }
    }
    return () => {
      active = false;
      abortRef.current?.abort();
      retryAbortRef.current?.abort();
      aiAbortRef.current?.abort();
    };
    // Only auto-start when opening a game without saved review
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id]);

  const getReviewedCategory = useCallback((rm: ReviewedMove): MoveCategory => {
    return (
      rm.category ??
      classifyMove({
        winBefore: rm.winBefore,
        winAfter: rm.winAfter,
        winLoss: rm.winLoss,
        playedBestMove: Boolean(rm.bestMoveUci && rm.uci === rm.bestMoveUci),
      })
    );
  }, []);

  const getMatchingPlies = useCallback(
    (rev: BasicGameReview | undefined, filter: ReviewCategoryFilter | null): number[] | null => {
      if (!rev || !filter) {
        return null;
      }
      return rev.moves
        .filter((rm) => {
          if (filter.color !== 'all' && rm.color !== filter.color) {
            return false;
          }
          return getReviewedCategory(rm) === filter.category;
        })
        .map((rm) => rm.ply);
    },
    [getReviewedCategory],
  );

  const filteredPlies = useMemo(
    () => getMatchingPlies(review, categoryFilter),
    [categoryFilter, getMatchingPlies, review],
  );

  const navBasePly = retryTarget ? retryTarget.ply : activePly;

  const canGoBackward = useMemo(() => {
    if (filteredPlies && filteredPlies.length > 0) {
      return filteredPlies.some((p) => p < navBasePly);
    }
    return navBasePly > 0;
  }, [filteredPlies, navBasePly]);

  const canGoForward = useMemo(() => {
    if (filteredPlies && filteredPlies.length > 0) {
      return filteredPlies.some((p) => p > navBasePly);
    }
    return navBasePly < game.moves.length;
  }, [filteredPlies, game.moves.length, navBasePly]);

  const navCurrent = useMemo(() => {
    if (filteredPlies && filteredPlies.length > 0) {
      const idx = filteredPlies.indexOf(navBasePly);
      return idx >= 0 ? idx + 1 : 0;
    }
    return navBasePly;
  }, [filteredPlies, navBasePly]);

  const navTotal =
    filteredPlies && filteredPlies.length > 0 ? filteredPlies.length : game.moves.length;

  const clearRetryState = useCallback(() => {
    retryAbortRef.current?.abort();
    retryAbortRef.current = null;
    setRetryTarget(null);
    setRetryFen(null);
    setRetryLastMove(null);
    setRetryBusy(false);
    setRetryBotThinking(false);
    setRetryEval(null);
    setRetryPlayedSan(null);
    setRetryLine([]);
    setRetryCurrentScore(null);
  }, []);

  const selectPlyClean = useCallback(
    (ply: number) => {
      setSequencePlayback(null);
      clearRetryState();
      setActivePly(ply);
    },
    [clearRetryState],
  );

  const goFirstPly = useCallback(() => {
    if (filteredPlies && filteredPlies.length > 0) {
      selectPlyClean(filteredPlies[0]!);
      return;
    }
    selectPlyClean(0);
  }, [filteredPlies, selectPlyClean]);

  const goPrevPly = useCallback(() => {
    if (filteredPlies && filteredPlies.length > 0) {
      for (let i = filteredPlies.length - 1; i >= 0; i -= 1) {
        if (filteredPlies[i]! < navBasePly) {
          selectPlyClean(filteredPlies[i]!);
          return;
        }
      }
      return;
    }
    selectPlyClean(Math.max(0, navBasePly - 1));
  }, [filteredPlies, navBasePly, selectPlyClean]);

  const goNextPly = useCallback(() => {
    if (filteredPlies && filteredPlies.length > 0) {
      for (let i = 0; i < filteredPlies.length; i += 1) {
        if (filteredPlies[i]! > navBasePly) {
          selectPlyClean(filteredPlies[i]!);
          return;
        }
      }
      return;
    }
    selectPlyClean(Math.min(game.moves.length, navBasePly + 1));
  }, [filteredPlies, game.moves.length, navBasePly, selectPlyClean]);

  const goLastPly = useCallback(() => {
    if (filteredPlies && filteredPlies.length > 0) {
      selectPlyClean(filteredPlies[filteredPlies.length - 1]!);
      return;
    }
    selectPlyClean(game.moves.length);
  }, [filteredPlies, game.moves.length, selectPlyClean]);

  const handleSelectCategoryFilter = useCallback(
    (next: ReviewCategoryFilter | null) => {
      setStatsModalOpen(false);
      if (!next) {
        setCategoryFilter(null);
        return;
      }
      const plies = getMatchingPlies(review, next);
      if (!plies || plies.length === 0) {
        setCategoryFilter(null);
        return;
      }
      setCategoryFilter(next);
      selectPlyClean(plies[0]!);
    },
    [getMatchingPlies, review, selectPlyClean],
  );

  // Keyboard navigation & Escape to close moves modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && movesModalOpen) {
        setMovesModalOpen(false);
        return;
      }
      if (movesModalOpen || statsModalOpen) {
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        return;
      }
      if (e.key === 'ArrowLeft') {
        goPrevPly();
      } else if (e.key === 'ArrowRight') {
        goNextPly();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNextPly, goPrevPly, movesModalOpen, statsModalOpen]);

  // Advance PV sequence playback automatically
  useEffect(() => {
    if (!sequencePlayback) {
      return;
    }
    if (sequencePlayback.stepIndex >= sequencePlayback.pvUci.length) {
      const doneTimer = setTimeout(() => setSequencePlayback(null), 900);
      return () => clearTimeout(doneTimer);
    }
    const timer = setTimeout(() => {
      setSequencePlayback((prev) => {
        if (!prev || prev.stepIndex >= prev.pvUci.length) {
          return null;
        }
        const uci = prev.pvUci[prev.stepIndex]!;
        if (uci.length < 4) {
          return null;
        }
        const applied = applyMove(prev.fen, {
          from: uci.slice(0, 2) as Square,
          to: uci.slice(2, 4) as Square,
          promotion: uci.length >= 5 ? (uci[4] as PieceType) : undefined,
        });
        if (!applied) {
          return null;
        }
        soundService.playMove();
        return {
          ...prev,
          stepIndex: prev.stepIndex + 1,
          fen: applied.fenAfter,
          lastMove: { from: applied.move.from, to: applied.move.to },
        };
      });
    }, 650);
    return () => clearTimeout(timer);
  }, [sequencePlayback]);

  const currentFen = useMemo(() => {
    if (sequencePlayback) {
      return sequencePlayback.fen;
    }
    if (retryFen) {
      return retryFen;
    }
    if (activePly <= 0) {
      return game.startingFen;
    }
    return game.moves[activePly - 1]?.fenAfter ?? game.startingFen;
  }, [activePly, game.moves, game.startingFen, retryFen, sequencePlayback]);

  const boardPosition = useMemo(() => getBoardPosition(currentFen), [currentFen]);

  const displayedCaptures = useMemo(() => {
    if (sequencePlayback || retryFen || (activePly === 0 && game.startingFen !== INITIAL_FEN)) {
      return {
        capturedByWhite: boardPosition.capturedByWhite,
        capturedByBlack: boardPosition.capturedByBlack,
      };
    }
    return getCapturedPiecesFromMoves(game.moves.slice(0, activePly));
  }, [
    activePly,
    boardPosition.capturedByBlack,
    boardPosition.capturedByWhite,
    game.moves,
    game.startingFen,
    retryFen,
    sequencePlayback,
  ]);

  const activeReviewedMove = useMemo(() => {
    if (!review || activePly <= 0) {
      return null;
    }
    return review.moves[activePly - 1] ?? null;
  }, [activePly, review]);

  const upcomingReviewedMove = useMemo(() => {
    if (!review || activePly < 0 || activePly >= review.moves.length) {
      return null;
    }
    return review.moves[activePly] ?? null;
  }, [activePly, review]);

  const displayedMoveForCard = activeReviewedMove ?? upcomingReviewedMove;

  // Play !! / ?? sounds when navigating onto a brilliant or blunder move in review
  useEffect(() => {
    if (prevSoundPlyRef.current === activePly) {
      return;
    }
    prevSoundPlyRef.current = activePly;
    if (retryTarget || sequencePlayback || !activeReviewedMove) {
      return;
    }
    if (activeReviewedMove.category === 'brilliant') {
      soundService.playBrilliant();
    } else if (activeReviewedMove.category === 'blunder') {
      soundService.playBlunder();
    }
  }, [activePly, activeReviewedMove, retryTarget, sequencePlayback]);

  // Load latest cached holistic AI report for this game from IndexedDB (or shared report payload)
  useEffect(() => {
    let cancelled = false;
    if (readOnlyShared) {
      setCachedReportEntry(null);
      return;
    }
    void getLatestHolisticReportForGame(game.id)
      .then((entry) => {
        if (!cancelled) {
          setCachedReportEntry(entry ?? null);
          if (entry) {
            setCoverageMode(entry.coverageMode);
          }
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [game.id, readOnlyShared]);

  // Show green best-move arrow for the position currently displayed on the board (before upcoming move).
  const bestMoveArrow = useMemo(() => {
    if (!review || retryTarget || sequencePlayback || !upcomingReviewedMove?.bestMoveUci) {
      return null;
    }
    return parseUciArrow(upcomingReviewedMove.bestMoveUci);
  }, [retryTarget, review, sequencePlayback, upcomingReviewedMove]);

  const lastMoveHighlight = useMemo(() => {
    if (sequencePlayback) {
      return sequencePlayback.lastMove;
    }
    if (retryTarget) {
      return retryLastMove;
    }
    const move = activePly > 0 ? game.moves[activePly - 1] : undefined;
    return move ? { from: move.from, to: move.to } : null;
  }, [activePly, game.moves, retryLastMove, retryTarget, sequencePlayback]);

  const boardMoveBadge = useMemo(() => {
    if (retryTarget || sequencePlayback || !activeReviewedMove || activePly <= 0) {
      return null;
    }
    const playedMove = game.moves[activePly - 1];
    if (!playedMove) {
      return null;
    }
    const category =
      activeReviewedMove.category ??
      classifyMove({
        winBefore: activeReviewedMove.winBefore,
        winAfter: activeReviewedMove.winAfter,
        winLoss: activeReviewedMove.winLoss,
        playedBestMove: Boolean(
          activeReviewedMove.bestMoveUci &&
          activeReviewedMove.uci === activeReviewedMove.bestMoveUci,
        ),
        evalBefore: activeReviewedMove.evalBefore,
        evalAfter: activeReviewedMove.evalAfter,
        mover: activeReviewedMove.color,
      });
    return { square: playedMove.to, category };
  }, [activePly, activeReviewedMove, game.moves, retryTarget, sequencePlayback]);

  const evalBarData = useMemo(() => {
    if (retryTarget && retryCurrentScore) {
      return {
        score: retryCurrentScore,
        whiteWinPercent: scoreToWhiteWinPercent(retryCurrentScore),
      };
    }
    if (retryTarget && retryEval) {
      return {
        score: retryEval.scoreAfter,
        whiteWinPercent: scoreToWhiteWinPercent(retryEval.scoreAfter),
      };
    }
    if (retryTarget && review) {
      const pre = review.evalGraph.find((pt) => pt.ply === retryTarget.ply - 1);
      if (pre) {
        return { score: pre.score, whiteWinPercent: pre.whiteWinPercent };
      }
    }
    const pt = review?.evalGraph.find((entry) => entry.ply === activePly) ?? review?.evalGraph[0];
    if (!pt) {
      return {
        score: { type: 'cp' as const, value: 0 },
        whiteWinPercent: 50,
      };
    }
    return { score: pt.score, whiteWinPercent: pt.whiteWinPercent };
  }, [activePly, retryCurrentScore, retryEval, retryTarget, review]);

  const keyMoments = useMemo(() => {
    if (!review) return [];
    if (review.keyMomentPlies && review.keyMomentPlies.length > 0) {
      return review.keyMomentPlies;
    }
    return review.worstMovesAll.map((m) => m.ply).sort((a, b) => a - b);
  }, [review]);

  const retryUserColor: Color | null = retryTarget
    ? game.mode === 'bot' && game.humanColor
      ? game.humanColor
      : retryTarget.color
    : null;

  const jumpNextKeyMoment = () => {
    const next = keyMoments.find((ply) => ply > navBasePly);
    if (next !== undefined) {
      selectPlyClean(next);
    }
  };

  const triggerBotReply = async (
    fenBeforeBot: string,
    botPly: number,
    controller: AbortController,
    precomputedAnalysis?: Awaited<ReturnType<typeof analyzeSinglePosition>>,
  ) => {
    try {
      const analysis =
        precomputedAnalysis ??
        (await analyzeSinglePosition(fenBeforeBot, {
          depth: Math.min(depthConfig.depth, 10),
          multiPv: 1,
          signal: controller.signal,
        }));
      if (controller.signal.aborted) {
        return;
      }

      if (!precomputedAnalysis) {
        const botPreScore = analysis.lines[0]?.score ?? { type: 'cp' as const, value: 0 };
        setRetryCurrentScore(botPreScore);
      }

      const replyUci = analysis.bestMove ?? analysis.lines[0]?.bestMove ?? null;
      if (replyUci && replyUci.length >= 4) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 350);
          controller.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
        if (controller.signal.aborted) {
          return;
        }
        const botApplied = applyMove(
          fenBeforeBot,
          {
            from: replyUci.slice(0, 2) as Square,
            to: replyUci.slice(2, 4) as Square,
            promotion: replyUci.length >= 5 ? (replyUci[4] as PieceType) : undefined,
          },
          botPly,
        );
        if (botApplied) {
          playAppliedMoveSound(botApplied);
          setRetryFen(botApplied.fenAfter);
          setRetryLastMove({ from: botApplied.move.from, to: botApplied.move.to });
          setRetryLine((prev) => [
            ...prev,
            {
              ply: botPly,
              moveNumber: botApplied.move.moveNumber,
              color: botApplied.move.color,
              san: botApplied.move.san,
            },
          ]);
          if (botApplied.gameOver.isOver) {
            const terminal = getTerminalPositionScore(botApplied.fenAfter);
            if (terminal) {
              setRetryCurrentScore(terminal);
            }
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError' && (err as Error)?.name !== 'EngineAbortedError') {
        resetEngineWorker();
      }
    } finally {
      if (!controller.signal.aborted) {
        setRetryBusy(false);
        setRetryBotThinking(false);
      }
    }
  };

  const enterRetryMode = (targetMove: ReviewedMove) => {
    retryAbortRef.current?.abort();
    retryAbortRef.current = null;
    setSequencePlayback(null);
    setActivePly(targetMove.ply - 1);
    setRetryTarget(targetMove);
    setRetryFen(targetMove.fenBefore);
    setRetryLastMove(null);
    setRetryEval(null);
    setRetryPlayedSan(null);
    setRetryLine([]);
    setRetryCurrentScore(null);

    const userColor: Color =
      game.mode === 'bot' && game.humanColor ? game.humanColor : targetMove.color;

    if (targetMove.color !== userColor) {
      setRetryBusy(true);
      setRetryBotThinking(true);
      const controller = new AbortController();
      retryAbortRef.current = controller;
      void triggerBotReply(targetMove.fenBefore, targetMove.ply, controller);
    } else {
      setRetryBusy(false);
      setRetryBotThinking(false);
    }
  };

  const exitRetryMode = () => {
    const returnPly = retryTarget ? retryTarget.ply : activePly;
    clearRetryState();
    setActivePly(returnPly);
  };

  const handleToggleSequence = () => {
    if (sequencePlayback) {
      setSequencePlayback(null);
      return;
    }
    const target = displayedMoveForCard;
    if (!target) {
      return;
    }
    const pv =
      target.pvUci && target.pvUci.length > 0
        ? target.pvUci
        : target.bestMoveUci
          ? [target.bestMoveUci]
          : [];
    if (pv.length === 0) {
      return;
    }
    setSequencePlayback({
      pvUci: pv,
      stepIndex: 0,
      fen: target.fenBefore,
      lastMove: null,
    });
  };

  const playAppliedMoveSound = (applied: NonNullable<ReturnType<typeof applyMove>>) => {
    if (applied.gameOver.isOver) {
      soundService.playGameEnd();
    } else if (applied.isCheck) {
      soundService.playCheck();
    } else if (applied.move.flags.includes('k') || applied.move.flags.includes('q')) {
      soundService.playCastle();
    } else if (applied.move.captured) {
      soundService.playCapture();
    } else {
      soundService.playMove();
    }
  };

  const handleRetryMove = (move: { from: Square; to: Square; promotion?: PieceType }) => {
    if (
      !retryTarget ||
      retryBusy ||
      boardPosition.gameOver.isOver ||
      (retryUserColor && boardPosition.turn !== retryUserColor)
    ) {
      return false;
    }
    const baseFen = retryFen ?? retryTarget.fenBefore;
    const nextPly = retryTarget.ply + retryLine.length;
    const applied = applyMove(baseFen, move, nextPly);
    if (!applied) {
      return false;
    }

    const isFirstUserMove = retryLine.length === 0 && retryTarget.color === retryUserColor;
    playAppliedMoveSound(applied);
    setRetryFen(applied.fenAfter);
    setRetryLastMove({ from: applied.move.from, to: applied.move.to });
    setRetryLine((prev) => [
      ...prev,
      {
        ply: nextPly,
        moveNumber: applied.move.moveNumber,
        color: applied.move.color,
        san: applied.move.san,
      },
    ]);
    if (isFirstUserMove) {
      setRetryPlayedSan(applied.move.san);
      setRetryEval(null);
    }
    setRetryBusy(true);
    setRetryBotThinking(!applied.gameOver.isOver);

    retryAbortRef.current?.abort();
    const controller = new AbortController();
    retryAbortRef.current = controller;

    void (async () => {
      try {
        const analysis = await analyzeSinglePosition(applied.fenAfter, {
          depth: Math.min(depthConfig.depth, 10),
          multiPv: 1,
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          return;
        }
        const scoreAfter = analysis.lines[0]?.score ?? { type: 'cp', value: 0 };
        setRetryCurrentScore(scoreAfter);
        if (isFirstUserMove) {
          setRetryEval(evaluateAlternativeAttempt(retryTarget, applied.move.uci, scoreAfter));
        }

        if (!applied.gameOver.isOver) {
          await triggerBotReply(applied.fenAfter, nextPly + 1, controller, analysis);
        } else if (!controller.signal.aborted) {
          setRetryBusy(false);
          setRetryBotThinking(false);
        }
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError' && (err as Error)?.name !== 'EngineAbortedError') {
          resetEngineWorker();
        }
        if (!controller.signal.aborted) {
          setRetryBusy(false);
          setRetryBotThinking(false);
        }
      }
    })();

    return true;
  };

  const handleExportAnnotatedPgn = () => {
    if (!review) {
      return;
    }
    const pgnText = exportAnnotatedPgn(game.moves, review, {
      white: game.whiteName,
      black: game.blackName,
      result: game.gameOver.result,
      date: game.createdAt.slice(0, 10).replace(/-/g, '.'),
    });
    const blob = new Blob([pgnText], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `review-${game.id}.pgn`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const holisticDigest = useMemo(() => {
    if (!review) return null;
    return buildHolisticGameDigest(game.moves, review, {
      whiteName: game.whiteName,
      blackName: game.blackName,
      result: game.gameOver.result,
      reason: game.gameOver.reason,
      humanColor: game.humanColor,
      botElo: game.botElo,
      mode: game.mode,
    });
  }, [game.blackName, game.botElo, game.gameOver.reason, game.gameOver.result, game.humanColor, game.mode, game.moves, game.whiteName, review]);

  const matchedReferences = useMemo(() => {
    if (!holisticDigest) return null;
    return matchGameReferences(holisticDigest);
  }, [holisticDigest]);

  const activeSharedAiReport = readOnlyShared ? (game.sharedAiReport ?? null) : null;
  const displayedAiReport: HolisticAiReport | null = activeSharedAiReport
    ? activeSharedAiReport
    : (cachedReportEntry?.report ?? null);
  const displayedAiMeta = activeSharedAiReport
    ? {
        model: activeSharedAiReport.meta.model,
        provider: activeSharedAiReport.meta.provider,
        coverageMode: activeSharedAiReport.meta.coverageMode,
        reviewDepth: activeSharedAiReport.meta.reviewDepth,
        createdAt: activeSharedAiReport.meta.createdAt,
        isShared: true,
      }
    : cachedReportEntry
      ? {
          model: cachedReportEntry.model,
          provider: cachedReportEntry.provider,
          coverageMode: cachedReportEntry.coverageMode,
          reviewDepth: cachedReportEntry.reviewDepth,
          createdAt: cachedReportEntry.createdAt,
          isShared: false,
        }
      : null;

  const handlePublishShare = async () => {
    if (!review || !user || readOnlyShared) {
      return;
    }
    setShareBusy(true);
    try {
      let targetGame = game;
      if (!targetGame.remoteId) {
        const synced = await syncReviewSaved(targetGame.id, review);
        if (synced) {
          targetGame = synced;
        }
      }
      if (!targetGame.remoteId) {
        return;
      }

      const aiPayload: SharedHolisticAiReport | null =
        includeAiInShare && cachedReportEntry
          ? {
              ...cachedReportEntry.report,
              meta: {
                model: cachedReportEntry.model,
                provider: cachedReportEntry.provider,
                tone: cachedReportEntry.tone,
                coverageMode: cachedReportEntry.coverageMode,
                locale: cachedReportEntry.locale,
                reviewDepth: cachedReportEntry.reviewDepth,
                createdAt: cachedReportEntry.createdAt,
              },
            }
          : null;

      const res = await apiClient.setReviewShare(targetGame.remoteId, true, aiPayload);
      await updateGameSyncMeta(targetGame.id, {
        shareId: res.shareId,
        isShared: res.isPublic,
      });
      onGameUpdated({
        ...targetGame,
        review,
        shareId: res.shareId,
        isShared: res.isPublic,
      });
      if (res.shareId && typeof window !== 'undefined') {
        const shareUrl = `${window.location.origin}/?share=${encodeURIComponent(res.shareId)}`;
        await navigator.clipboard.writeText(shareUrl).catch(() => undefined);
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2500);
      }
      setShareModalOpen(false);
    } finally {
      setShareBusy(false);
    }
  };

  const handleGenerateHolisticReport = async (mode: HolisticCoverageMode) => {
    if (!review || !holisticDigest || !matchedReferences) return;
    if (!isAiConfigured(aiConfig)) {
      setAiModalOpen(true);
      return;
    }
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;

    setAiGenerating(true);
    setAiProgress({ stage: 'main', done: 0, total: 1 });
    setAiError(null);
    setCoverageMode(mode);

    try {
      const { report, model, provider } = await generateHolisticGameReview(
        holisticDigest,
        matchedReferences,
        aiConfig,
        {
          locale,
          coverageMode: mode,
          onProgress: (evt) => setAiProgress(evt),
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted) {
        return;
      }
      const entry: CachedHolisticAiReport = {
        key: buildHolisticReportKey(game.id, review, aiConfig, locale, mode),
        gameId: game.id,
        reviewDepth: review.depth,
        reviewAnalyzedAt: review.analyzedAt,
        report,
        followUps: cachedReportEntry?.gameId === game.id ? cachedReportEntry.followUps : [],
        model,
        provider,
        tone: aiConfig.tone,
        coverageMode: mode,
        locale,
        createdAt: new Date().toISOString(),
      };
      await saveCachedHolisticReport(entry);
      setCachedReportEntry(entry);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return;
      }
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setAiError(`${t.review.aiError}${detail}`);
    } finally {
      if (!controller.signal.aborted) {
        setAiGenerating(false);
        setAiProgress(null);
      }
    }
  };

  const handleExplainRoutineMove = async (targetMove: CompactMoveDigest) => {
    if (!holisticDigest || !cachedReportEntry) return;
    if (!isAiConfigured(aiConfig)) {
      setAiModalOpen(true);
      return;
    }
    setExplainingPly(targetMove.ply);
    setAiError(null);
    try {
      const res = await explainMoveInGameContext(
        {
          digest: holisticDigest,
          targetMove,
          reportSummary: `${cachedReportEntry.report.headline}: ${cachedReportEntry.report.executiveSummary}`,
          locale,
          tone: aiConfig.tone,
        },
        aiConfig,
      );
      const nextNotes = [
        ...cachedReportEntry.report.moveNotes.filter((n) => n.ply !== targetMove.ply),
        { ply: targetMove.ply, contextNote: res.text },
      ].sort((a, b) => a.ply - b.ply);
      const updatedEntry: CachedHolisticAiReport = {
        ...cachedReportEntry,
        report: {
          ...cachedReportEntry.report,
          moveNotes: nextNotes,
        },
      };
      await saveCachedHolisticReport(updatedEntry);
      setCachedReportEntry(updatedEntry);
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setAiError(`${t.review.aiError}${detail}`);
    } finally {
      setExplainingPly(null);
    }
  };

  const handleAskHolisticQuestion = async (question: string) => {
    if (!holisticDigest || !review || questionBusy) return;
    if (!isAiConfigured(aiConfig)) {
      setAiModalOpen(true);
      return;
    }

    setQuestionBusy(true);
    setAiError(null);

    try {
      const focusReviewMove = displayedMoveForCard ?? null;
      const focusCompactMove = focusReviewMove
        ? (holisticDigest.moves.find((m) => m.ply === focusReviewMove.ply) ?? null)
        : null;

      let verifiedCandidate: HolisticFollowUpItem['verifiedCandidate'];
      if (focusReviewMove) {
        const candidate = extractCandidateMoveFromQuestion(focusReviewMove.fenBefore, question);
        if (candidate) {
          const analysis = await analyzeSinglePosition(candidate.fenAfter, {
            depth: Math.min(depthConfig.depth, 10),
            multiPv: 1,
          });
          const topLine = analysis.lines[0];
          const evalText = topLine ? formatScore(topLine.score) : '0.0';
          const pvSan = topLine?.pv ? convertUciPvToSan(candidate.fenAfter, topLine.pv, 5) : [];
          verifiedCandidate = {
            san: candidate.san,
            evalText,
            lineSan: [candidate.san, ...pvSan],
          };
        }
      }

      const summaryContext = displayedAiReport
        ? `${displayedAiReport.headline}: ${displayedAiReport.executiveSummary}`
        : undefined;

      const res = await explainMoveInGameContext(
        {
          digest: holisticDigest,
          targetMove: focusCompactMove,
          reportSummary: summaryContext,
          locale,
          tone: aiConfig.tone,
          question,
          candidateVerification: verifiedCandidate
            ? {
                candidateSan: verifiedCandidate.san,
                candidateEval: verifiedCandidate.evalText,
                candidateLineSan: verifiedCandidate.lineSan,
              }
            : undefined,
        },
        aiConfig,
      );

      const newFollowUp: HolisticFollowUpItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        question,
        ply: focusCompactMove?.ply,
        moveLabel: focusCompactMove?.label,
        verifiedCandidate,
        aiText: res.text,
        aiModel: res.model,
        createdAt: new Date().toISOString(),
      };

      if (cachedReportEntry) {
        const updatedEntry: CachedHolisticAiReport = {
          ...cachedReportEntry,
          followUps: [...cachedReportEntry.followUps, newFollowUp],
        };
        await saveCachedHolisticReport(updatedEntry);
        setCachedReportEntry(updatedEntry);
      } else {
        const placeholderEntry: CachedHolisticAiReport = {
          key: buildHolisticReportKey(game.id, review, aiConfig, locale, coverageMode),
          gameId: game.id,
          reviewDepth: review.depth,
          reviewAnalyzedAt: review.analyzedAt,
          report: {
            headline: locale === 'pt-BR' ? 'Consulta com IA' : 'AI Q&A',
            characterTags: [],
            executiveSummary: '',
            whiteAssessment: { summary: `${game.whiteName}: ${review.accuracyWhite}%`, strength: '', weakness: '' },
            blackAssessment: { summary: `${game.blackName}: ${review.accuracyBlack}%`, strength: '', weakness: '' },
            phases: [],
            decisiveMoments: [],
            moveNotes: [],
            references: { techniques: [], historicalGames: [] },
            studyPlan: [],
          },
          followUps: [newFollowUp],
          model: res.model,
          provider: res.provider,
          tone: aiConfig.tone,
          coverageMode,
          locale,
          createdAt: new Date().toISOString(),
        };
        await saveCachedHolisticReport(placeholderEntry);
        setCachedReportEntry(placeholderEntry);
      }
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setAiError(`${t.review.aiError}${detail}`);
    } finally {
      setQuestionBusy(false);
    }
  };

  const handleCopyMarkdown = () => {
    if (!displayedAiReport || !holisticDigest) return;
    const md = formatHolisticReportAsMarkdown(displayedAiReport, holisticDigest, locale);
    void navigator.clipboard.writeText(md).catch(() => undefined);
    setMarkdownCopied(true);
    setTimeout(() => setMarkdownCopied(false), 2000);
  };

  const getReviewPlayerAvatarUrl = useCallback(
    (c: Color): string | null => {
      if (game.mode === 'bot') {
        const human = game.humanColor ?? 'w';
        return c === human ? playerAvatarUrl : getBotAvatarUrl(game.botElo);
      }
      if (game.mode === 'pass-and-play') {
        return c === 'w' ? playerAvatarUrl : null;
      }
      return null;
    },
    [game.botElo, game.humanColor, game.mode, playerAvatarUrl],
  );

  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor: Color = flipped ? 'b' : 'w';
  const progressPct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  const localExplanation = displayedMoveForCard
    ? buildLocalExplanation(displayedMoveForCard, locale, review?.opening)
    : null;
  const hasRealHolisticReport = Boolean(
    displayedAiReport &&
      (displayedAiReport.executiveSummary.trim().length > 0 ||
        displayedAiReport.phases.length > 0 ||
        displayedAiReport.decisiveMoments.length > 0),
  );
  const hideBoardOnMobile = !isDesktopReview && reviewTab === 'ai' && mobileBoardCollapsed;

  return (
    <div className="h-full min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,min(980px,calc(100dvh-85px)))_minmax(450px,520px)] lg:grid-rows-[minmax(0,auto)] lg:content-start gap-1.5 lg:gap-4 items-center lg:items-stretch justify-start lg:justify-center overflow-hidden">
      {/* Board + EvalBar + navigation */}
      {!hideBoardOnMobile && (
        <div
          data-testid="review-board-column"
          className="w-full max-w-[calc(100dvh-250px)] sm:max-w-[min(80vw,calc(100dvh-260px))] lg:max-w-none flex flex-col justify-start gap-1 lg:gap-1.5 shrink-0"
        >
        <div className="w-full flex items-stretch gap-1 sm:gap-2">
          <EvalBar
            score={evalBarData.score}
            whiteWinPercent={evalBarData.whiteWinPercent}
            flipped={flipped}
          />
          <div className="flex-1 min-w-0">
            <ChessBoard
              fen={currentFen}
              flipped={flipped}
              interactive={Boolean(retryTarget) && !retryBusy && !boardPosition.gameOver.isOver}
              allowedColor={retryUserColor ?? 'both'}
              allowDrawing={!retryTarget && !sequencePlayback}
              lastMove={lastMoveHighlight}
              bestMoveArrow={bestMoveArrow}
              moveBadge={boardMoveBadge}
              onMove={handleRetryMove}
              promotionPromptLabel={t.play.choosePromotion}
            />
          </div>
        </div>

        <div className="px-2 sm:px-0">
          <ReviewNavBar
            leftPlayer={{
              name: topColor === 'w' ? game.whiteName : game.blackName,
              color: topColor,
              avatarUrl: getReviewPlayerAvatarUrl(topColor),
              capturedPieces:
                topColor === 'w'
                  ? displayedCaptures.capturedByWhite
                  : displayedCaptures.capturedByBlack,
              materialAdvantage:
                topColor === 'w'
                  ? Math.max(0, boardPosition.materialDiffWhite)
                  : Math.max(0, -boardPosition.materialDiffWhite),
              isActiveTurn: boardPosition.turn === topColor,
            }}
            rightPlayer={{
              name: bottomColor === 'w' ? game.whiteName : game.blackName,
              color: bottomColor,
              avatarUrl: getReviewPlayerAvatarUrl(bottomColor),
              capturedPieces:
                bottomColor === 'w'
                  ? displayedCaptures.capturedByWhite
                  : displayedCaptures.capturedByBlack,
              materialAdvantage:
                bottomColor === 'w'
                  ? Math.max(0, boardPosition.materialDiffWhite)
                  : Math.max(0, -boardPosition.materialDiffWhite),
              isActiveTurn: boardPosition.turn === bottomColor,
            }}
            currentPly={navCurrent}
            totalPlies={navTotal}
            inRetryMode={Boolean(retryTarget)}
            canGoBackward={canGoBackward}
            canGoForward={canGoForward}
            isFiltered={Boolean(filteredPlies && filteredPlies.length > 0)}
            onFirst={goFirstPly}
            onPrev={goPrevPly}
            onNext={goNextPly}
            onLast={goLastPly}
          />
        </div>
      </div>
      )}

      {/* Review sidebar: locked to left column height on desktop, zero scroll on mobile */}
      <div
        data-testid="review-sidebar-container"
        className="w-full px-2 sm:px-0 flex-1 min-h-0 overflow-hidden lg:overflow-visible lg:flex-none lg:relative lg:h-full"
      >
        <div className="h-full min-h-0 flex flex-col gap-1 lg:[@media(min-height:780px)]:gap-1.5 lg:absolute lg:inset-0 overflow-hidden">
        {/* Single-row compact toolbar inside right panel */}
        <div
          data-testid="review-toolbar"
          className="shrink-0 flex items-center justify-between gap-1.5 rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] px-2 py-1 lg:px-2.5"
        >
          <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
            {readOnlyShared && (
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold shrink-0">
                <Share2 className="w-3 h-3" />
                <span className="hidden sm:inline">{t.review.sharedReadOnlyBadge}</span>
              </div>
            )}
            <button
              type="button"
              data-testid="open-moves-modal-btn"
              onClick={() => setMovesModalOpen(true)}
              title={t.review.movesModalTitle}
              className="h-7 lg:h-auto inline-flex items-center gap-1 px-2 py-0.5 lg:py-1 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-[11px] sm:text-xs font-medium whitespace-nowrap min-w-0 cursor-pointer"
            >
              <ListOrdered className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                <span className="hidden sm:inline">{t.review.movesModalBtn} </span>({game.moves.length})
              </span>
            </button>
            {!isDesktopReview && review && !analyzing && (
              <button
                type="button"
                data-testid="open-stats-modal-btn"
                onClick={() => setStatsModalOpen(true)}
                title={t.review.statsTitle}
                className={`h-7 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] sm:text-xs font-medium whitespace-nowrap min-w-0 cursor-pointer ${
                  categoryFilter
                    ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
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
            {review && !analyzing && (
              <div
                data-testid="review-mode-switch"
                className="inline-flex items-center rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-900 p-0.5 shrink-0"
              >
                <button
                  type="button"
                  data-testid="review-tab-standard"
                  title={t.review.tabs.standardTitle}
                  onClick={() => {
                    setReviewTab('standard');
                    setMobileBoardCollapsed(false);
                  }}
                  className={`h-6 px-2 rounded-md text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                    reviewTab === 'standard'
                      ? 'bg-white dark:bg-[#2a2825] text-stone-900 dark:text-stone-50 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  {t.review.tabs.standard}
                </button>
                <button
                  type="button"
                  data-testid="review-tab-ai"
                  title={t.review.tabs.aiTitle}
                  onClick={() => setReviewTab('ai')}
                  className={`h-6 inline-flex items-center gap-1 px-2 rounded-md text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                    reviewTab === 'ai'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-indigo-600 dark:hover:text-indigo-300'
                  }`}
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>{t.review.tabs.ai}</span>
                  {hasRealHolisticReport && (
                    <span
                      data-testid="ai-report-ready-dot"
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        reviewTab === 'ai' ? 'bg-emerald-300' : 'bg-indigo-500'
                      }`}
                    />
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!readOnlyShared && user && (
              <button
                type="button"
                data-testid="share-review-btn"
                disabled={!review || shareBusy}
                onClick={() => {
                  setIncludeAiInShare(false);
                  setShareModalOpen(true);
                }}
                title={t.review.shareBtn}
                className="h-7 w-7 lg:h-auto lg:w-auto inline-flex items-center justify-center lg:gap-1 lg:px-2 lg:py-1 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 text-xs font-medium cursor-pointer"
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
              disabled={!review}
              onClick={handleExportAnnotatedPgn}
              title={t.review.exportAnnotatedPgn}
              className="h-7 w-7 lg:h-auto lg:w-auto inline-flex items-center justify-center lg:p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="ai-settings-btn"
              onClick={() => setAiModalOpen(true)}
              title={t.review.aiSettings}
              className={`h-7 w-7 lg:h-auto lg:w-auto inline-flex items-center justify-center lg:p-1.5 rounded-lg border cursor-pointer ${
                isAiConfigured(aiConfig)
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              title={t.play.flipBoard}
              className="h-7 w-7 lg:h-auto lg:w-auto inline-flex items-center justify-center lg:p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            {!readOnlyShared && (
              <button
                type="button"
                data-testid="review-settings-btn"
                onClick={() => setAnalysisSettingsOpen(true)}
                title={t.review.analysisSettingsTitle}
                className="h-7 w-7 lg:h-auto lg:w-auto inline-flex items-center justify-center lg:p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Analysis progress bar inside right column */}
        {analyzing && (
          <div
            data-testid="review-progress-banner"
            className="shrink-0 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 space-y-1.5"
          >
            <div className="flex items-center justify-between text-xs sm:text-sm font-medium">
              <span>{t.review.analyzing}</span>
              <div className="flex items-center gap-2.5">
                <span className="font-mono">
                  {progress.done}/{progress.total} ({progressPct}%)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    abortRef.current?.abort();
                    setAnalyzing(false);
                  }}
                  className="underline cursor-pointer"
                >
                  {t.review.cancel}
                </button>
              </div>
            </div>
            <div className="w-full h-1.5 rounded-full bg-stone-300 dark:bg-stone-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Retry mode panel */}
        {retryTarget && (
          <div
            data-testid="retry-panel"
            className="shrink-0 rounded-xl border-2 border-amber-500/70 bg-amber-500/10 p-3.5 space-y-2.5"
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
                  onClick={() => enterRetryMode(retryTarget)}
                  className="px-2.5 py-1 rounded-lg border border-stone-400 dark:border-stone-600 hover:bg-stone-200 dark:hover:bg-stone-800 text-xs font-medium cursor-pointer"
                >
                  {t.review.retryReset}
                </button>
                <button
                  type="button"
                  data-testid="back-to-review-btn"
                  onClick={exitRetryMode}
                  className="px-2.5 py-1 rounded-lg bg-stone-800 text-white text-xs font-medium cursor-pointer"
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
        )}

        {/* Standard (non-AI) review tab vs Holistic AI Review tab */}
        {review && !retryTarget && reviewTab === 'ai' && holisticDigest && matchedReferences && (
          <AiReviewPanel
            review={review}
            digest={holisticDigest}
            matchedRefs={matchedReferences}
            activePly={activePly}
            aiConfig={aiConfig}
            report={displayedAiReport}
            reportMeta={displayedAiMeta}
            followUps={readOnlyShared ? [] : (cachedReportEntry?.followUps ?? [])}
            generating={aiGenerating}
            progress={aiProgress}
            error={aiError}
            coverageMode={coverageMode}
            readOnlyShared={readOnlyShared}
            isDesktop={isDesktopReview}
            mobileBoardCollapsed={mobileBoardCollapsed}
            studyLessonsRefreshKey={studyLessonsRefreshKey}
            onToggleMobileBoard={() => setMobileBoardCollapsed((v) => !v)}
            onCoverageModeChange={setCoverageMode}
            onSelectPly={selectPlyClean}
            onGenerate={(mode) => void handleGenerateHolisticReport(mode)}
            onCancelGenerate={() => {
              aiAbortRef.current?.abort();
              setAiGenerating(false);
              setAiProgress(null);
            }}
            onOpenAiSettings={() => setAiModalOpen(true)}
            onExplainRoutineMove={handleExplainRoutineMove}
            explainingPly={explainingPly}
            onAskQuestion={handleAskHolisticQuestion}
            questionBusy={questionBusy}
            onCopyMarkdown={handleCopyMarkdown}
            markdownCopied={markdownCopied}
            onOpenStudyLab={(req) => setStudyLabRequest(req)}
          />
        )}

        {/* Accuracy, Category Statistics (inline on desktop, modal button on mobile), Eval Graph & Local Coach */}
        {review && !retryTarget && reviewTab === 'standard' && (
          <>
            {isDesktopReview && (
              <div className="flex-1 min-h-0 flex flex-col">
                <ReviewStatsCard
                  review={review}
                  variant="sidebar"
                  whiteLabel={game.whiteName}
                  blackLabel={game.blackName}
                  activeFilter={categoryFilter}
                  onSelectFilter={handleSelectCategoryFilter}
                />
              </div>
            )}

            <div className="shrink-0">
              <EvalChart
                compact
                points={review.evalGraph}
                activePly={activePly}
                moves={review.moves}
                turningPointPly={review.turningPointPly}
                onSelectPly={selectPlyClean}
                footerRight={
                  displayedMoveForCard ? (
                    <>
                      <MoveCategoryBadge
                        compact
                        truncateLabel
                        category={
                          displayedMoveForCard.category ??
                          classifyMove({
                            winBefore: displayedMoveForCard.winBefore,
                            winAfter: displayedMoveForCard.winAfter,
                            winLoss: displayedMoveForCard.winLoss,
                            playedBestMove: Boolean(
                              displayedMoveForCard.bestMoveUci &&
                              displayedMoveForCard.uci === displayedMoveForCard.bestMoveUci,
                            ),
                          })
                        }
                      />
                      <span className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md text-[11px] sm:text-xs leading-tight whitespace-nowrap shrink-0 border border-stone-300 dark:border-[#3d3933] bg-stone-100 dark:bg-[#2a2723] text-stone-700 dark:text-[#c7c2b8]">
                        {t.review.bestMove}:{' '}
                        <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                          {displayedMoveForCard.bestMoveSan ??
                            displayedMoveForCard.bestMoveUci ??
                            '—'}
                        </strong>
                      </span>
                    </>
                  ) : undefined
                }
              />
            </div>

            {/* Pure local Stockfish Explanation Card (fixed height on desktop; fills locked mobile space with zero layout shift) */}
            {displayedMoveForCard && (
              <div
                data-testid="coach-card"
                className="flex-1 min-h-0 lg:flex-none lg:h-[116px] overflow-hidden flex flex-col rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] px-3 py-2 gap-1"
              >
                <div
                  data-testid="coach-card-header"
                  className="shrink-0 flex flex-nowrap items-center justify-between gap-1.5"
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                    <MoveCategoryBadge
                      compact
                      truncateLabel={!isDesktopReview}
                      category={displayedMoveForCard.category ?? 'good'}
                    />
                    <span className="font-mono text-xs sm:text-sm font-bold whitespace-nowrap shrink-0">
                      {displayedMoveForCard.moveNumber}
                      {displayedMoveForCard.color === 'w' ? '.' : '...'}{' '}
                      {displayedMoveForCard.san}
                    </span>
                    <span className="font-mono text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 whitespace-nowrap shrink-0">
                      ({formatScore(displayedMoveForCard.evalAfter)})
                    </span>
                  </div>
                  {displayedMoveForCard.phase && (
                    <span className="px-2 py-0.5 rounded-full bg-stone-200/80 dark:bg-stone-800 text-stone-700 dark:text-stone-300 text-[10px] font-semibold whitespace-nowrap shrink-0">
                      {t.review.phases[displayedMoveForCard.phase]}
                    </span>
                  )}
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                  {localExplanation && (
                    <p
                      data-testid="move-local-explanation"
                      className="text-xs text-stone-700 dark:text-stone-200 leading-snug"
                    >
                      {localExplanation}
                    </p>
                  )}
                </div>

                <div className="shrink-0 h-[20px] pt-1 border-t border-stone-200/80 dark:border-stone-800 flex items-center gap-1.5 text-[11px] min-w-0">
                  {displayedMoveForCard.pvSan && displayedMoveForCard.pvSan.length > 0 && (
                    <>
                      <span className="font-semibold text-stone-500 dark:text-stone-400 shrink-0">
                        {t.review.bestLineLabel}:
                      </span>
                      <span className="font-mono text-emerald-700 dark:text-emerald-400 truncate">
                        {displayedMoveForCard.pvSan.join(' ')}
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}

            <ReviewActionDock
              moves={game.moves}
              reviewedMoves={review?.moves}
              activePly={navBasePly}
              totalPlies={game.moves.length}
              inRetryMode={Boolean(retryTarget)}
              isSequencePlaying={Boolean(sequencePlayback)}
              canRetry={Boolean(displayedMoveForCard)}
              canShowBest={Boolean(
                displayedMoveForCard &&
                  ((displayedMoveForCard.pvUci && displayedMoveForCard.pvUci.length > 0) ||
                    displayedMoveForCard.bestMoveUci),
              )}
              hasNextImportant={keyMoments.some((p) => p > navBasePly)}
              showActionButtons={isDesktopReview}
              filteredPlies={filteredPlies}
              activeFilter={categoryFilter}
              onClearFilter={() => setCategoryFilter(null)}
              canNext={canGoForward}
              onSelectPly={selectPlyClean}
              onRetry={() => {
                if (displayedMoveForCard) {
                  enterRetryMode(displayedMoveForCard);
                }
              }}
              onToggleBest={handleToggleSequence}
              onNext={goNextPly}
              onNextImportant={jumpNextKeyMoment}
            />
          </>
        )}
        </div>
      </div>

      {/* Moves List Modal */}
      {movesModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3"
          onClick={() => setMovesModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            data-testid="moves-modal"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[75dvh] flex flex-col rounded-2xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1f1d1a] p-4 shadow-2xl space-y-3"
          >
            <div className="shrink-0 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold flex items-center gap-2">
                <ListOrdered className="w-4 h-4 text-emerald-500" />
                {t.review.movesModalTitle}
              </h2>
              <button
                type="button"
                data-testid="close-moves-modal-btn"
                aria-label={t.review.closeMovesModal}
                onClick={() => setMovesModalOpen(false)}
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 flex flex-col">
              <MoveList
                moves={game.moves}
                activePly={activePly}
                onSelectPly={(ply) => {
                  selectPlyClean(ply);
                  setMovesModalOpen(false);
                }}
                emptyText={t.play.noMovesYet}
              />
            </div>
          </div>
        </div>
      )}

      {/* Mobile Review Statistics Modal */}
      {!isDesktopReview && statsModalOpen && review && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3"
          onClick={() => setStatsModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            data-testid="review-stats-modal"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1f1d1a] p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-emerald-500" />
                {t.review.statsTitle}
              </h2>
              <button
                type="button"
                data-testid="close-stats-modal-btn"
                aria-label={t.review.closeMovesModal}
                onClick={() => setStatsModalOpen(false)}
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ReviewStatsCard
              review={review}
              variant="modal"
              whiteLabel={game.whiteName}
              blackLabel={game.blackName}
              activeFilter={categoryFilter}
              onSelectFilter={handleSelectCategoryFilter}
            />
          </div>
        </div>
      )}

      {/* Analysis Settings Modal (depth preset + re-analyze) */}
      {analysisSettingsOpen && !readOnlyShared && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3"
          onClick={() => setAnalysisSettingsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            data-testid="review-settings-modal"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1f1d1a] p-4 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Settings className="w-4 h-4 text-emerald-500" />
                {t.review.analysisSettingsTitle}
              </h2>
              <button
                type="button"
                data-testid="close-review-settings-btn"
                aria-label={t.review.closeMovesModal}
                onClick={() => setAnalysisSettingsOpen(false)}
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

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
                onChange={(e) => setDepthPreset(e.target.value as ReviewDepthPreset)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
              >
                <option value="fast">{t.review.depthPresets.fast}</option>
                <option value="standard">{t.review.depthPresets.standard}</option>
                <option value="deep">{t.review.depthPresets.deep}</option>
              </select>
            </div>

            <button
              type="button"
              data-testid="reanalyze-btn"
              disabled={analyzing}
              onClick={() => {
                setAnalysisSettingsOpen(false);
                void startAnalysis(depthPreset);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              {t.review.reanalyze}
            </button>
          </div>
        </div>
      )}

      {shareModalOpen && !readOnlyShared && user && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3"
          onClick={() => setShareModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            data-testid="share-review-modal"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1f1d1a] p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Share2 className="w-4 h-4 text-emerald-500" />
                {t.review.shareModal.title}
              </h2>
              <button
                type="button"
                aria-label={t.review.shareModal.cancel}
                onClick={() => setShareModalOpen(false)}
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              {t.review.shareModal.description}
            </p>
            {cachedReportEntry && hasRealHolisticReport ? (
              <label className="flex items-start gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="share-include-ai-checkbox"
                  checked={includeAiInShare}
                  onChange={(e) => setIncludeAiInShare(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span className="space-y-0.5">
                  <span className="block font-semibold text-stone-800 dark:text-stone-100">
                    {t.review.shareModal.includeAiLabel}
                  </span>
                  <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                    {t.review.shareModal.includeAiHint}
                  </span>
                </span>
              </label>
            ) : (
              <p className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 p-2 text-[11px] text-stone-500 dark:text-stone-400">
                {t.review.shareModal.noAiHint}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-medium cursor-pointer"
              >
                {t.review.shareModal.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-share-review-btn"
                disabled={shareBusy}
                onClick={() => void handlePublishShare()}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {shareCopied ? t.review.shareModal.copiedBtn : t.review.shareModal.copyLinkBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {studyLabRequest && (
        <StudyBoardModal
          request={studyLabRequest}
          aiConfig={aiConfig}
          isDesktop={isDesktopReview}
          onOpenAiSettings={() => setAiModalOpen(true)}
          onLessonSaved={() => setStudyLessonsRefreshKey((k) => k + 1)}
          onClose={() => setStudyLabRequest(null)}
        />
      )}

      {aiModalOpen && (
        <AIConfigModal
          initialConfig={aiConfig}
          onSave={(next) => setAiConfig(next)}
          onClose={() => setAiModalOpen(false)}
        />
      )}
    </div>
  );
}
