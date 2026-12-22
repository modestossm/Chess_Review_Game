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
  exportAnnotatedPgn,
  formatScore,
  matchGameReferences,
  scoreToWhiteWinPercent,
  type BasicGameReview,
  type MoveCategory,
  type ReviewedMove,
} from '@chess/review-core';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AiReviewPanel } from '../components/AiReviewPanel';
import { ChessBoard, type BoardArrow } from '../components/ChessBoard';
import { EvalBar } from '../components/EvalBar';
import { EvalChart } from '../components/EvalChart';
import { ReviewActionDock } from '../components/ReviewActionDock';
import { ReviewNavBar } from '../components/ReviewNavBar';
import {
  MoveCategoryBadge,
  ReviewStatsCard,
  type ReviewCategoryFilter,
} from '../components/ReviewStatsCard';
import type { StudyLabLaunchRequest } from '../components/StudyBoardModal';
import { Card, hasOpenModal } from '../components/ui';
import { UnfavoriteConfirmModal } from '../components/UnfavoriteConfirmModal';
import { useAuth } from '../contexts/AuthContext';
import { usePlayerProfile } from '../contexts/PlayerAvatarContext';
import { MobileReviewDock } from '../features/review/MobileReviewDock';
import { MobileReviewHeader } from '../features/review/MobileReviewHeader';
import {
  MobileReviewInspectModal,
  MobileReviewOptionsModal,
} from '../features/review/MobileReviewOverlays';
import { RetryPanel, ReviewModals } from '../features/review/ReviewModals';
import { ReviewToolbar } from '../features/review/ReviewToolbar';
import { useRetryAlternative } from '../features/review/useRetryAlternative';
import { useReviewAi } from '../features/review/useReviewAi';
import { useReviewAnalysis } from '../features/review/useReviewAnalysis';
import { useClipboardFeedback } from '../hooks/useClipboardFeedback';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useI18n } from '../i18n/I18nContext';
import type { SharedHolisticAiReport } from '../services/aiCoach';
import { apiClient } from '../services/apiClient';
import { getBotAvatarUrl } from '../services/playerAvatar';
import { soundService } from '../services/sound';
import { updateGameSyncMeta, type StoredGame } from '../services/storage';
import { syncGameFavorite, syncReviewSaved } from '../services/syncService';
import { downloadTextFile, uciToBoardArrow } from '../utils/chessDisplay';

interface ReviewViewProps {
  game: StoredGame;
  readOnlyShared?: boolean;
  onGameUpdated: (updated: StoredGame) => void;
  onBack?: () => void;
}

interface SequencePlaybackState {
  pvUci: string[];
  stepIndex: number;
  fen: string;
  lastMove: BoardArrow | null;
}

function resolveReviewedCategory(rm: ReviewedMove): MoveCategory {
  return (
    rm.category ??
    classifyMove({
      winBefore: rm.winBefore,
      winAfter: rm.winAfter,
      winLoss: rm.winLoss,
      playedBestMove: Boolean(rm.bestMoveUci && rm.uci === rm.bestMoveUci),
      evalBefore: rm.evalBefore,
      evalAfter: rm.evalAfter,
      mover: rm.color,
    })
  );
}

export function ReviewView({
  game,
  readOnlyShared = false,
  onGameUpdated,
  onBack,
}: ReviewViewProps) {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { playerAvatarUrl } = usePlayerProfile();
  const isDesktopReview = useMediaQuery('(min-width: 1024px)', true);
  const { copied: shareCopied, copy: copyShareLink } = useClipboardFeedback(2500);

  const [shareBusy, setShareBusy] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [includeAiInShare, setIncludeAiInShare] = useState(false);
  const [reviewTab, setReviewTab] = useState<'standard' | 'ai'>('standard');
  const [mobileBoardCollapsed, setMobileBoardCollapsed] = useState(false);
  const [studyLabRequest, setStudyLabRequest] = useState<StudyLabLaunchRequest | null>(null);
  const [studyLessonsRefreshKey, setStudyLessonsRefreshKey] = useState(0);
  const [activePly, setActivePly] = useState(0);
  const [flipped, setFlipped] = useState(game.humanColor === 'b');
  const [movesModalOpen, setMovesModalOpen] = useState(false);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  const [mobileInspectOpen, setMobileInspectOpen] = useState(false);
  const [mobileOptionsOpen, setMobileOptionsOpen] = useState(false);
  const [analysisSettingsOpen, setAnalysisSettingsOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [confirmUnfavoriteOpen, setConfirmUnfavoriteOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<ReviewCategoryFilter | null>(null);
  const [sequencePlayback, setSequencePlayback] = useState<SequencePlaybackState | null>(null);
  const prevSoundPlyRef = useRef(0);

  useEffect(() => {
    if (isDesktopReview) {
      setStatsModalOpen(false);
      setMobileInspectOpen(false);
      setMobileOptionsOpen(false);
    }
  }, [isDesktopReview]);

  const {
    review,
    depthPreset,
    setDepthPreset,
    depthConfig,
    analyzing,
    progress,
    startAnalysis,
    cancelAnalysis,
  } = useReviewAnalysis({
    game,
    readOnlyShared,
    isAuthenticated: Boolean(user),
    onGameUpdated,
    onReviewReplaced: () => setCategoryFilter(null),
  });

  useEffect(() => {
    setActivePly(0);
    setCategoryFilter(null);
    prevSoundPlyRef.current = 0;
    setMovesModalOpen(false);
    setMobileInspectOpen(false);
    setMobileOptionsOpen(false);
    setSequencePlayback(null);
    setMobileBoardCollapsed(false);
    setReviewTab('standard');
    setShareModalOpen(false);
    setIncludeAiInShare(false);
    setStudyLabRequest(null);
    setConfirmUnfavoriteOpen(false);
  }, [game.id, game.moves.length, game.review]);

  const currentFenBeforeRetry = useMemo(() => {
    if (sequencePlayback) return sequencePlayback.fen;
    if (activePly <= 0) return game.startingFen;
    return game.moves[activePly - 1]?.fenAfter ?? game.startingFen;
  }, [activePly, game.moves, game.startingFen, sequencePlayback]);

  // Need boardPosition for retry hook, computed cleanly below via live retryFen
  const [retryFenMirror, setRetryFenMirror] = useState<string | null>(null);
  const effectiveFen = sequencePlayback
    ? sequencePlayback.fen
    : (retryFenMirror ?? currentFenBeforeRetry);
  const boardPosition = useMemo(() => getBoardPosition(effectiveFen), [effectiveFen]);

  const handlePrepareRetryEnter = useCallback((plyBefore: number) => {
    setSequencePlayback(null);
    setActivePly(plyBefore);
  }, []);

  const retry = useRetryAlternative({
    game,
    analysisDepth: depthConfig.depth,
    isGameOver: boardPosition.gameOver.isOver,
    boardTurn: boardPosition.turn,
    onPrepareEnter: handlePrepareRetryEnter,
  });

  useEffect(() => {
    setRetryFenMirror(retry.retryFen);
  }, [retry.retryFen]);

  const getMatchingPlies = useCallback(
    (rev: BasicGameReview | undefined, filter: ReviewCategoryFilter | null): number[] | null => {
      if (!rev || !filter) return null;
      return rev.moves
        .filter((rm) => {
          if (filter.color !== 'all' && rm.color !== filter.color) return false;
          return resolveReviewedCategory(rm) === filter.category;
        })
        .map((rm) => rm.ply);
    },
    [],
  );

  const filteredPlies = useMemo(
    () => getMatchingPlies(review, categoryFilter),
    [categoryFilter, getMatchingPlies, review],
  );

  const navBasePly = retry.retryTarget ? retry.retryTarget.ply : activePly;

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

  const selectPlyClean = useCallback(
    (ply: number) => {
      setSequencePlayback(null);
      retry.clearRetryState();
      setActivePly(ply);
    },
    [retry],
  );

  const goFirstPly = useCallback(() => {
    selectPlyClean(filteredPlies && filteredPlies.length > 0 ? filteredPlies[0]! : 0);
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
    selectPlyClean(
      filteredPlies && filteredPlies.length > 0
        ? filteredPlies[filteredPlies.length - 1]!
        : game.moves.length,
    );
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (hasOpenModal()) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') goPrevPly();
      else if (e.key === 'ArrowRight') goNextPly();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNextPly, goPrevPly]);

  const displayedCaptures = useMemo(() => {
    if (
      sequencePlayback ||
      retry.retryFen ||
      (activePly === 0 && game.startingFen !== INITIAL_FEN)
    ) {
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
    retry.retryFen,
    sequencePlayback,
  ]);

  const activeReviewedMove = review && activePly > 0 ? (review.moves[activePly - 1] ?? null) : null;
  const upcomingReviewedMove =
    review && activePly >= 0 && activePly < review.moves.length
      ? (review.moves[activePly] ?? null)
      : null;
  const displayedMoveForCard = activeReviewedMove ?? upcomingReviewedMove;

  useEffect(() => {
    if (prevSoundPlyRef.current === activePly) return;
    prevSoundPlyRef.current = activePly;
    if (retry.retryTarget || sequencePlayback || !activeReviewedMove) return;
    if (activeReviewedMove.category === 'brilliant') {
      soundService.playBrilliant();
    } else if (activeReviewedMove.category === 'blunder') {
      soundService.playBlunder();
    }
  }, [activePly, activeReviewedMove, retry.retryTarget, sequencePlayback]);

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
  }, [
    game.blackName,
    game.botElo,
    game.gameOver.reason,
    game.gameOver.result,
    game.humanColor,
    game.mode,
    game.moves,
    game.whiteName,
    review,
  ]);

  const matchedReferences = useMemo(
    () => (holisticDigest ? matchGameReferences(holisticDigest) : null),
    [holisticDigest],
  );

  const ai = useReviewAi({
    game,
    review,
    holisticDigest,
    matchedReferences,
    displayedMoveForCard,
    analysisDepth: depthConfig.depth,
    locale,
    aiErrorLabel: t.review.aiError,
    readOnlyShared,
    onNeedAiConfig: () => setAiModalOpen(true),
  });

  const bestMoveArrow = useMemo<BoardArrow | null>(() => {
    if (!review || retry.retryTarget || sequencePlayback) return null;
    const arrow = uciToBoardArrow(upcomingReviewedMove?.bestMoveUci, '#16a34a');
    return arrow ? { from: arrow.from, to: arrow.to } : null;
  }, [retry.retryTarget, review, sequencePlayback, upcomingReviewedMove]);

  const lastMoveHighlight = useMemo(() => {
    if (sequencePlayback) return sequencePlayback.lastMove;
    if (retry.retryTarget) return retry.retryLastMove;
    const move = activePly > 0 ? game.moves[activePly - 1] : undefined;
    return move ? { from: move.from, to: move.to } : null;
  }, [activePly, game.moves, retry.retryLastMove, retry.retryTarget, sequencePlayback]);

  const boardMoveBadge = useMemo(() => {
    if (retry.retryTarget || sequencePlayback || !activeReviewedMove || activePly <= 0) return null;
    const playedMove = game.moves[activePly - 1];
    if (!playedMove) return null;
    return { square: playedMove.to, category: resolveReviewedCategory(activeReviewedMove) };
  }, [activePly, activeReviewedMove, game.moves, retry.retryTarget, sequencePlayback]);

  const evalBarData = useMemo(() => {
    if (retry.retryTarget && retry.retryCurrentScore) {
      return {
        score: retry.retryCurrentScore,
        whiteWinPercent: scoreToWhiteWinPercent(retry.retryCurrentScore),
      };
    }
    if (retry.retryTarget && retry.retryEval) {
      return {
        score: retry.retryEval.scoreAfter,
        whiteWinPercent: scoreToWhiteWinPercent(retry.retryEval.scoreAfter),
      };
    }
    if (retry.retryTarget && review) {
      const pre = review.evalGraph.find((pt) => pt.ply === retry.retryTarget!.ply - 1);
      if (pre) return { score: pre.score, whiteWinPercent: pre.whiteWinPercent };
    }
    const pt = review?.evalGraph.find((entry) => entry.ply === activePly) ?? review?.evalGraph[0];
    if (!pt) return { score: { type: 'cp' as const, value: 0 }, whiteWinPercent: 50 };
    return { score: pt.score, whiteWinPercent: pt.whiteWinPercent };
  }, [activePly, retry.retryCurrentScore, retry.retryEval, retry.retryTarget, review]);

  const keyMoments = useMemo(() => {
    if (!review) return [];
    if (review.keyMomentPlies && review.keyMomentPlies.length > 0) return review.keyMomentPlies;
    return review.worstMovesAll.map((m) => m.ply).sort((a, b) => a - b);
  }, [review]);

  const jumpNextKeyMoment = () => {
    const next = keyMoments.find((ply) => ply > navBasePly);
    if (next !== undefined) selectPlyClean(next);
  };

  const exitRetryMode = () => {
    const returnPly = retry.retryTarget ? retry.retryTarget.ply : activePly;
    retry.clearRetryState();
    setActivePly(returnPly);
  };

  const handleToggleSequence = () => {
    if (sequencePlayback) {
      setSequencePlayback(null);
      return;
    }
    const target = displayedMoveForCard;
    if (!target) return;
    const bestUci = target.bestMoveUci ?? target.pvUci?.[0];
    if (!bestUci || bestUci.length < 4) return;
    const applied = applyMove(target.fenBefore, {
      from: bestUci.slice(0, 2) as Square,
      to: bestUci.slice(2, 4) as Square,
      promotion: bestUci.length >= 5 ? (bestUci[4] as PieceType) : undefined,
    });
    if (!applied) return;
    soundService.playMove();
    setSequencePlayback({
      pvUci: [bestUci],
      stepIndex: 1,
      fen: applied.fenAfter,
      lastMove: { from: applied.move.from, to: applied.move.to },
    });
  };

  const handleExportAnnotatedPgn = () => {
    if (!review) return;
    const pgnText = exportAnnotatedPgn(game.moves, review, {
      white: game.whiteName,
      black: game.blackName,
      result: game.gameOver.result,
      date: game.createdAt.slice(0, 10).replace(/-/g, '.'),
    });
    downloadTextFile(`review-${game.id}.pgn`, pgnText, 'application/x-chess-pgn;charset=utf-8');
  };

  const applyFavorite = (nextFavorite: boolean) => {
    onGameUpdated({ ...game, isFavorite: nextFavorite });
    void syncGameFavorite(game, nextFavorite, Boolean(user)).then((synced) => {
      if (synced.remoteId && synced.remoteId !== game.remoteId) {
        onGameUpdated({
          ...game,
          isFavorite: nextFavorite,
          remoteId: synced.remoteId,
          syncedAt: synced.syncedAt,
        });
      }
    });
  };

  const handleToggleFavorite = () => {
    if (readOnlyShared) return;
    if (game.isFavorite) {
      setConfirmUnfavoriteOpen(true);
      return;
    }
    applyFavorite(true);
  };

  const handlePublishShare = async () => {
    if (!review || !user || readOnlyShared) return;
    setShareBusy(true);
    try {
      let targetGame = game;
      if (!targetGame.remoteId) {
        const synced = await syncReviewSaved(targetGame.id, review);
        if (synced) targetGame = synced;
      }
      if (!targetGame.remoteId) return;

      const aiPayload: SharedHolisticAiReport | null =
        includeAiInShare && ai.cachedReportEntry
          ? {
              ...ai.cachedReportEntry.report,
              meta: {
                model: ai.cachedReportEntry.model,
                provider: ai.cachedReportEntry.provider,
                tone: ai.cachedReportEntry.tone,
                coverageMode: ai.cachedReportEntry.coverageMode,
                locale: ai.cachedReportEntry.locale,
                reviewDepth: ai.cachedReportEntry.reviewDepth,
                createdAt: ai.cachedReportEntry.createdAt,
              },
            }
          : null;

      const res = await apiClient.setReviewShare(targetGame.remoteId, true, aiPayload);
      await updateGameSyncMeta(targetGame.id, {
        shareId: res.shareId,
        isShared: res.isPublic,
      });
      onGameUpdated({ ...targetGame, review, shareId: res.shareId, isShared: res.isPublic });
      if (res.shareId && typeof window !== 'undefined') {
        await copyShareLink(`${window.location.origin}/?share=${encodeURIComponent(res.shareId)}`);
      }
      setShareModalOpen(false);
    } finally {
      setShareBusy(false);
    }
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
  const hideBoardOnMobile = !isDesktopReview && reviewTab === 'ai' && mobileBoardCollapsed;
  const topPlayerName = topColor === 'w' ? game.whiteName : game.blackName;
  const bottomPlayerName = bottomColor === 'w' ? game.whiteName : game.blackName;
  const topPlayerAdv =
    topColor === 'w'
      ? Math.max(0, boardPosition.materialDiffWhite)
      : Math.max(0, -boardPosition.materialDiffWhite);
  const bottomPlayerAdv =
    bottomColor === 'w'
      ? Math.max(0, boardPosition.materialDiffWhite)
      : Math.max(0, -boardPosition.materialDiffWhite);
  const activeEvalScore = displayedMoveForCard?.evalAfter ?? evalBarData.score;
  const activeEvalWhiteFavored = activeEvalScore.value >= 0;

  if (!isDesktopReview) {
    return (
      <div className="h-full min-h-0 w-full flex flex-col overflow-hidden bg-surface-canvas">
        <MobileReviewHeader
          hasReview={Boolean(review)}
          analyzing={analyzing}
          categoryFilter={categoryFilter}
          onBack={() => {
            if (reviewTab === 'ai') {
              setReviewTab('standard');
              setMobileBoardCollapsed(false);
              return;
            }
            onBack?.();
          }}
          onOpenInspect={() => setMobileInspectOpen(true)}
          onOpenOptions={() => setMobileOptionsOpen(true)}
        />

        {reviewTab === 'ai' && review && holisticDigest && matchedReferences ? (
          <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden px-2 py-1.5">
            {!hideBoardOnMobile && (
              <div
                data-testid="review-board-column"
                className="w-full max-w-[min(100vw,calc(100dvh-372px))] mx-auto flex flex-col gap-1 shrink-0"
              >
                <div className="w-full flex items-stretch gap-1">
                  <EvalBar
                    score={evalBarData.score}
                    whiteWinPercent={evalBarData.whiteWinPercent}
                    flipped={flipped}
                  />
                  <div className="flex-1 min-w-0">
                    <ChessBoard
                      fen={effectiveFen}
                      flipped={flipped}
                      interactive={false}
                      allowedColor="both"
                      allowDrawing={false}
                      lastMove={lastMoveHighlight}
                      bestMoveArrow={bestMoveArrow}
                      moveBadge={boardMoveBadge}
                      onMove={() => false}
                      promotionPromptLabel={t.play.choosePromotion}
                    />
                  </div>
                </div>

                <div
                  data-testid="mobile-ai-move-nav"
                  className="flex items-center justify-between gap-2 rounded-lg border border-line-subtle bg-surface-card px-2 py-1"
                >
                  <button
                    type="button"
                    disabled={!canGoBackward}
                    onClick={goPrevPly}
                    className="h-7 px-2 rounded-md border border-line-strong bg-surface-subtle hover:bg-surface-inset text-[11px] font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center gap-0.5 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>{t.review.studyLab.prevStep}</span>
                  </button>
                  <span className="font-mono text-[11px] tabular-nums text-stone-600 dark:text-stone-300">
                    {t.review.studyLab.mobileMoveLabel
                      .replace('{current}', String(navCurrent))
                      .replace('{total}', String(navTotal))}
                  </span>
                  <button
                    type="button"
                    disabled={!canGoForward}
                    onClick={goNextPly}
                    className="h-7 px-2 rounded-md border border-line-strong bg-surface-subtle hover:bg-surface-inset text-[11px] font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center gap-0.5 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <span>{t.review.studyLab.nextStep}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            <AiReviewPanel
              review={review}
              digest={holisticDigest}
              matchedRefs={matchedReferences}
              activePly={activePly}
              aiConfig={ai.aiConfig}
              report={ai.displayedAiReport}
              reportMeta={ai.displayedAiMeta}
              followUps={readOnlyShared ? [] : (ai.cachedReportEntry?.followUps ?? [])}
              generating={ai.aiGenerating}
              progress={ai.aiProgress}
              error={ai.aiError}
              coverageMode={ai.coverageMode}
              readOnlyShared={readOnlyShared}
              isDesktop={false}
              mobileBoardCollapsed={mobileBoardCollapsed}
              studyLessonsRefreshKey={studyLessonsRefreshKey}
              onToggleMobileBoard={() => setMobileBoardCollapsed((v) => !v)}
              onCoverageModeChange={ai.setCoverageMode}
              onSelectPly={selectPlyClean}
              onGenerate={(mode) => void ai.generateReport(mode)}
              onCancelGenerate={ai.cancelGenerate}
              onOpenAiSettings={() => setAiModalOpen(true)}
              onExplainRoutineMove={ai.explainRoutineMove}
              explainingPly={ai.explainingPly}
              onAskQuestion={ai.askQuestion}
              questionBusy={ai.questionBusy}
              onCopyMarkdown={ai.copyMarkdown}
              markdownCopied={ai.markdownCopied}
              onOpenStudyLab={(req) => setStudyLabRequest(req)}
            />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
            {/* Top coach card / progress / retry panel above the board */}
            <div className="shrink-0 px-2 pt-1.5">
              {analyzing ? (
                <div
                  data-testid="review-progress-banner"
                  className="rounded-xl border border-emerald-600/35 bg-emerald-500/8 px-3 py-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span>{t.review.analyzing}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono tabular-nums">
                        {progress.done}/{progress.total} ({progressPct}%)
                      </span>
                      <button
                        type="button"
                        onClick={cancelAnalysis}
                        className="underline cursor-pointer"
                      >
                        {t.review.cancel}
                      </button>
                    </div>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-surface-inset overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-150"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              ) : retry.retryTarget ? (
                <RetryPanel
                  retryTarget={retry.retryTarget}
                  retryLine={retry.retryLine}
                  retryBusy={retry.retryBusy}
                  retryBotThinking={retry.retryBotThinking}
                  retryEval={retry.retryEval}
                  retryPlayedSan={retry.retryPlayedSan}
                  retryCurrentScore={retry.retryCurrentScore}
                  onReset={() => retry.enterRetryMode(retry.retryTarget!)}
                  onExit={exitRetryMode}
                />
              ) : displayedMoveForCard ? (
                <Card
                  testId="coach-card"
                  className="h-[78px] px-2.5 py-2 flex flex-col gap-1 overflow-hidden shadow-xs"
                >
                  <div
                    data-testid="coach-card-header"
                    className="shrink-0 flex items-center justify-between gap-1.5"
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                      <MoveCategoryBadge
                        compact
                        truncateLabel
                        category={displayedMoveForCard.category ?? 'good'}
                      />
                      <span className="font-mono text-xs font-bold whitespace-nowrap shrink-0 text-stone-900 dark:text-stone-100">
                        {displayedMoveForCard.moveNumber}
                        {displayedMoveForCard.color === 'w' ? '.' : '...'}{' '}
                        {displayedMoveForCard.san}
                      </span>
                      {displayedMoveForCard.bestMoveSan &&
                        displayedMoveForCard.bestMoveSan !== displayedMoveForCard.san && (
                          <span className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                            · {t.review.dockBest}:{' '}
                            <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                              {displayedMoveForCard.bestMoveSan}
                            </strong>
                          </span>
                        )}
                    </div>
                    <div className="shrink-0 flex items-center gap-1">
                      <span
                        data-testid="mobile-move-counter"
                        className="shrink-0 px-1.5 py-0.5 rounded-md font-mono text-[10.5px] font-semibold leading-tight tabular-nums border border-line-strong bg-surface-inset text-stone-700 dark:text-stone-200"
                      >
                        {navCurrent}/{navTotal}
                      </span>
                      <span
                        className={`shrink-0 px-1.5 py-0.5 rounded-md font-mono text-[11px] font-bold leading-tight border ${
                          activeEvalWhiteFavored
                            ? 'bg-[#f2efe8] text-[#1c1917] border-stone-300'
                            : 'bg-[#2b2926] text-[#f5f2eb] border-stone-600'
                        }`}
                      >
                        {formatScore(activeEvalScore)}
                      </span>
                    </div>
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
                </Card>
              ) : (
                <div className="h-[78px]" aria-hidden="true" />
              )}
            </div>

            {/* Center full-width Board + EvalBar + compact players strip */}
            <div
              data-testid="review-board-column"
              className="flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-1"
            >
              <div className="w-full max-w-[min(100vw,calc(100dvh-258px))] px-2 flex items-center justify-between gap-2 text-[11px] leading-tight text-stone-600 dark:text-stone-300">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-[2px] border shrink-0 ${
                      topColor === 'w'
                        ? 'bg-stone-100 border-stone-400'
                        : 'bg-stone-800 border-stone-600'
                    }`}
                  />
                  <span
                    className={`truncate ${
                      boardPosition.turn === topColor
                        ? 'font-semibold text-stone-900 dark:text-stone-100'
                        : ''
                    }`}
                  >
                    {topPlayerName}
                  </span>
                  {topPlayerAdv > 0 && (
                    <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
                      +{topPlayerAdv}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  {bottomPlayerAdv > 0 && (
                    <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
                      +{bottomPlayerAdv}
                    </span>
                  )}
                  <span
                    className={`truncate ${
                      boardPosition.turn === bottomColor
                        ? 'font-semibold text-stone-900 dark:text-stone-100'
                        : ''
                    }`}
                  >
                    {bottomPlayerName}
                  </span>
                  <span
                    className={`w-2 h-2 rounded-[2px] border shrink-0 ${
                      bottomColor === 'w'
                        ? 'bg-stone-100 border-stone-400'
                        : 'bg-stone-800 border-stone-600'
                    }`}
                  />
                </div>
              </div>

              <div className="w-full max-w-[min(100vw,calc(100dvh-258px))] flex items-stretch gap-1">
                <EvalBar
                  score={evalBarData.score}
                  whiteWinPercent={evalBarData.whiteWinPercent}
                  flipped={flipped}
                />
                <div className="flex-1 min-w-0">
                  <ChessBoard
                    fen={effectiveFen}
                    flipped={flipped}
                    interactive={
                      Boolean(retry.retryTarget) && !retry.retryBusy && !boardPosition.gameOver.isOver
                    }
                    allowedColor={retry.retryUserColor ?? 'both'}
                    allowDrawing={!retry.retryTarget && !sequencePlayback}
                    lastMove={lastMoveHighlight}
                    bestMoveArrow={bestMoveArrow}
                    moveBadge={boardMoveBadge}
                    onMove={retry.handleRetryMove}
                    promotionPromptLabel={t.play.choosePromotion}
                  />
                </div>
              </div>
            </div>

            {/* Bottom move strip (< moves >) + primary action bar */}
            <MobileReviewDock
              moves={game.moves}
              reviewedMoves={review?.moves}
              activePly={navBasePly}
              inRetryMode={Boolean(retry.retryTarget)}
              isSequencePlaying={Boolean(sequencePlayback)}
              canRetry={Boolean(displayedMoveForCard)}
              canShowBest={Boolean(
                displayedMoveForCard &&
                  ((displayedMoveForCard.pvUci && displayedMoveForCard.pvUci.length > 0) ||
                    displayedMoveForCard.bestMoveUci),
              )}
              canGoBackward={canGoBackward}
              canGoForward={canGoForward}
              hasNextImportant={keyMoments.some((p) => p > navBasePly)}
              hasRealHolisticReport={ai.hasRealHolisticReport}
              filteredPlies={filteredPlies}
              activeFilter={categoryFilter}
              onClearFilter={() => setCategoryFilter(null)}
              onSelectPly={selectPlyClean}
              onPrev={goPrevPly}
              onNext={goNextPly}
              onRetry={() => {
                if (displayedMoveForCard) retry.enterRetryMode(displayedMoveForCard);
              }}
              onToggleBest={handleToggleSequence}
              onOpenAiTab={() => setReviewTab('ai')}
              onNextImportant={jumpNextKeyMoment}
            />
          </div>
        )}

        <MobileReviewInspectModal
          open={mobileInspectOpen}
          onClose={() => setMobileInspectOpen(false)}
          game={game}
          review={review}
          activePly={activePly}
          categoryFilter={categoryFilter}
          onSelectPly={selectPlyClean}
          onSelectCategoryFilter={handleSelectCategoryFilter}
          onOpenAiTab={() => setReviewTab('ai')}
        />

        <MobileReviewOptionsModal
          open={mobileOptionsOpen}
          onClose={() => setMobileOptionsOpen(false)}
          readOnlyShared={readOnlyShared}
          isAuthenticated={Boolean(user)}
          isFavorite={Boolean(game.isFavorite)}
          hasReview={Boolean(review)}
          analyzing={analyzing}
          depthPreset={depthPreset}
          onDepthPresetChange={setDepthPreset}
          onStartAnalysis={(preset) => void startAnalysis(preset)}
          shareBusy={shareBusy}
          shareCopied={shareCopied}
          aiConfig={ai.aiConfig}
          onToggleFavorite={handleToggleFavorite}
          onFlipBoard={() => setFlipped((f) => !f)}
          onOpenShareModal={() => {
            setIncludeAiInShare(false);
            setShareModalOpen(true);
          }}
          onExportAnnotatedPgn={handleExportAnnotatedPgn}
          onOpenAiSettings={() => setAiModalOpen(true)}
        />

        <ReviewModals
          game={game}
          review={review}
          activePly={activePly}
          isDesktopReview={false}
          readOnlyShared={readOnlyShared}
          isAuthenticated={Boolean(user)}
          categoryFilter={categoryFilter}
          movesModalOpen={movesModalOpen}
          onCloseMovesModal={() => setMovesModalOpen(false)}
          statsModalOpen={statsModalOpen}
          onCloseStatsModal={() => setStatsModalOpen(false)}
          analysisSettingsOpen={analysisSettingsOpen}
          onCloseAnalysisSettings={() => setAnalysisSettingsOpen(false)}
          depthPreset={depthPreset}
          onDepthPresetChange={setDepthPreset}
          analyzing={analyzing}
          onStartAnalysis={(preset) => void startAnalysis(preset)}
          shareModalOpen={shareModalOpen}
          onCloseShareModal={() => setShareModalOpen(false)}
          canIncludeAiInShare={Boolean(ai.cachedReportEntry && ai.hasRealHolisticReport)}
          includeAiInShare={includeAiInShare}
          onIncludeAiInShareChange={setIncludeAiInShare}
          shareBusy={shareBusy}
          shareCopied={shareCopied}
          onPublishShare={() => void handlePublishShare()}
          studyLabRequest={studyLabRequest}
          onCloseStudyLab={() => setStudyLabRequest(null)}
          onStudyLessonSaved={() => setStudyLessonsRefreshKey((k) => k + 1)}
          aiModalOpen={aiModalOpen}
          onOpenAiSettings={() => setAiModalOpen(true)}
          onCloseAiModal={() => setAiModalOpen(false)}
          aiConfig={ai.aiConfig}
          onSaveAiConfig={ai.setAiConfig}
          onSelectPly={selectPlyClean}
          onSelectCategoryFilter={handleSelectCategoryFilter}
        />

        <UnfavoriteConfirmModal
          game={confirmUnfavoriteOpen ? game : null}
          onCancel={() => setConfirmUnfavoriteOpen(false)}
          onConfirm={() => {
            setConfirmUnfavoriteOpen(false);
            applyFavorite(false);
          }}
        />
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,min(980px,calc(100dvh-85px)))_minmax(450px,520px)] lg:grid-rows-[minmax(0,auto)] lg:content-start gap-1.5 lg:gap-4 items-center lg:items-stretch justify-start lg:justify-center overflow-hidden max-lg:[@media(max-height:740px)]:overflow-y-auto max-lg:[@media(max-height:740px)]:overscroll-contain">
      {!hideBoardOnMobile && (
        <div
          data-testid="review-board-column"
          className="w-full max-w-[min(100vw,420px)] max-lg:[@media(min-height:741px)]:max-w-[calc(100dvh-250px)] max-lg:sm:[@media(min-height:741px)]:max-w-[min(80vw,calc(100dvh-260px))] lg:max-w-none flex flex-col justify-start gap-1 lg:gap-1.5 shrink-0"
        >
          <div className="w-full flex items-stretch gap-1 sm:gap-2">
            <EvalBar
              score={evalBarData.score}
              whiteWinPercent={evalBarData.whiteWinPercent}
              flipped={flipped}
            />
            <div className="flex-1 min-w-0">
              <ChessBoard
                fen={effectiveFen}
                flipped={flipped}
                interactive={
                  Boolean(retry.retryTarget) && !retry.retryBusy && !boardPosition.gameOver.isOver
                }
                allowedColor={retry.retryUserColor ?? 'both'}
                allowDrawing={!retry.retryTarget && !sequencePlayback}
                lastMove={lastMoveHighlight}
                bestMoveArrow={bestMoveArrow}
                moveBadge={boardMoveBadge}
                onMove={retry.handleRetryMove}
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
              inRetryMode={Boolean(retry.retryTarget)}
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

      <div
        data-testid="review-sidebar-container"
        className={`w-full px-2 sm:px-0 flex-1 min-h-0 overflow-hidden lg:overflow-visible lg:flex-none lg:relative lg:h-full ${
          hideBoardOnMobile
            ? ''
            : 'max-lg:[@media(max-height:740px)]:flex-none max-lg:[@media(max-height:740px)]:shrink-0 max-lg:[@media(max-height:740px)]:overflow-visible max-lg:[@media(max-height:740px)]:pb-2'
        }`}
      >
        <div
          className={`h-full min-h-0 flex flex-col gap-1 lg:[@media(min-height:780px)]:gap-1.5 lg:absolute lg:inset-0 overflow-hidden ${
            hideBoardOnMobile
              ? ''
              : 'max-lg:[@media(max-height:740px)]:h-auto max-lg:[@media(max-height:740px)]:overflow-visible'
          }`}
        >
          <ReviewToolbar
            readOnlyShared={readOnlyShared}
            isAuthenticated={Boolean(user)}
            isDesktopReview={isDesktopReview}
            isFavorite={Boolean(game.isFavorite)}
            hasReview={Boolean(review)}
            analyzing={analyzing}
            movesCount={game.moves.length}
            categoryFilter={categoryFilter}
            reviewTab={reviewTab}
            hasRealHolisticReport={ai.hasRealHolisticReport}
            shareBusy={shareBusy}
            shareCopied={shareCopied}
            aiConfig={ai.aiConfig}
            onToggleFavorite={handleToggleFavorite}
            onOpenMovesModal={() => setMovesModalOpen(true)}
            onOpenStatsModal={() => setStatsModalOpen(true)}
            onSelectReviewTab={(tab) => {
              setReviewTab(tab);
              if (tab === 'standard') setMobileBoardCollapsed(false);
            }}
            onOpenShareModal={() => {
              setIncludeAiInShare(false);
              setShareModalOpen(true);
            }}
            onExportAnnotatedPgn={handleExportAnnotatedPgn}
            onOpenAiSettings={() => setAiModalOpen(true)}
            onFlipBoard={() => setFlipped((f) => !f)}
            onOpenAnalysisSettings={() => setAnalysisSettingsOpen(true)}
          />

          {analyzing && (
            <div
              data-testid="review-progress-banner"
              className="shrink-0 rounded-xl border border-emerald-600/35 bg-emerald-500/8 px-3 py-2 space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs sm:text-sm font-medium">
                <span>{t.review.analyzing}</span>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono tabular-nums">
                    {progress.done}/{progress.total} ({progressPct}%)
                  </span>
                  <button
                    type="button"
                    onClick={cancelAnalysis}
                    className="underline cursor-pointer"
                  >
                    {t.review.cancel}
                  </button>
                </div>
              </div>
              <div className="w-full h-1.5 rounded-full bg-surface-inset overflow-hidden">
                <div
                  className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {retry.retryTarget && (
            <RetryPanel
              retryTarget={retry.retryTarget}
              retryLine={retry.retryLine}
              retryBusy={retry.retryBusy}
              retryBotThinking={retry.retryBotThinking}
              retryEval={retry.retryEval}
              retryPlayedSan={retry.retryPlayedSan}
              retryCurrentScore={retry.retryCurrentScore}
              onReset={() => retry.enterRetryMode(retry.retryTarget!)}
              onExit={exitRetryMode}
            />
          )}

          {review &&
            !retry.retryTarget &&
            reviewTab === 'ai' &&
            holisticDigest &&
            matchedReferences && (
              <AiReviewPanel
                review={review}
                digest={holisticDigest}
                matchedRefs={matchedReferences}
                activePly={activePly}
                aiConfig={ai.aiConfig}
                report={ai.displayedAiReport}
                reportMeta={ai.displayedAiMeta}
                followUps={readOnlyShared ? [] : (ai.cachedReportEntry?.followUps ?? [])}
                generating={ai.aiGenerating}
                progress={ai.aiProgress}
                error={ai.aiError}
                coverageMode={ai.coverageMode}
                readOnlyShared={readOnlyShared}
                isDesktop={isDesktopReview}
                mobileBoardCollapsed={mobileBoardCollapsed}
                studyLessonsRefreshKey={studyLessonsRefreshKey}
                onToggleMobileBoard={() => setMobileBoardCollapsed((v) => !v)}
                onCoverageModeChange={ai.setCoverageMode}
                onSelectPly={selectPlyClean}
                onGenerate={(mode) => void ai.generateReport(mode)}
                onCancelGenerate={ai.cancelGenerate}
                onOpenAiSettings={() => setAiModalOpen(true)}
                onExplainRoutineMove={ai.explainRoutineMove}
                explainingPly={ai.explainingPly}
                onAskQuestion={ai.askQuestion}
                questionBusy={ai.questionBusy}
                onCopyMarkdown={ai.copyMarkdown}
                markdownCopied={ai.markdownCopied}
                onOpenStudyLab={(req) => setStudyLabRequest(req)}
              />
            )}

          {review && !retry.retryTarget && reviewTab === 'standard' && (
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
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] sm:text-xs leading-tight whitespace-nowrap shrink-0 border border-line-subtle bg-surface-subtle text-stone-600 dark:text-stone-300">
                        {t.review.bestMove}:{' '}
                        <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                          {displayedMoveForCard.bestMoveSan ??
                            displayedMoveForCard.bestMoveUci ??
                            '—'}
                        </strong>
                      </span>
                    ) : undefined
                  }
                />
              </div>

              {displayedMoveForCard && (
                <Card
                  testId="coach-card"
                  className="flex-1 min-h-[88px] lg:flex-none lg:h-[116px] overflow-hidden flex flex-col px-2.5 py-1.5 lg:px-3 lg:py-2 gap-0.5 lg:gap-1"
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
                      <span className="font-mono text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0">
                        {displayedMoveForCard.moveNumber}
                        {displayedMoveForCard.color === 'w' ? '.' : '...'}{' '}
                        {displayedMoveForCard.san}
                      </span>
                      <span className="font-mono text-[11px] sm:text-xs tabular-nums text-stone-500 dark:text-stone-400 whitespace-nowrap shrink-0">
                        ({formatScore(displayedMoveForCard.evalAfter)})
                      </span>
                    </div>
                    {displayedMoveForCard.phase && (
                      <span className="px-2 py-0.5 rounded-md bg-surface-inset text-stone-700 dark:text-stone-300 text-[10px] font-medium whitespace-nowrap shrink-0">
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

                  <div className="shrink-0 h-[20px] pt-1 border-t border-line-subtle flex items-center gap-1.5 text-[11px] min-w-0">
                    {displayedMoveForCard.pvSan && displayedMoveForCard.pvSan.length > 0 && (
                      <>
                        <span className="font-medium text-stone-500 dark:text-stone-400 shrink-0">
                          {t.review.bestLineLabel}:
                        </span>
                        <span className="font-mono text-emerald-700 dark:text-emerald-400 truncate">
                          {displayedMoveForCard.pvSan.join(' ')}
                        </span>
                      </>
                    )}
                  </div>
                </Card>
              )}

              <ReviewActionDock
                moves={game.moves}
                reviewedMoves={review?.moves}
                activePly={navBasePly}
                totalPlies={game.moves.length}
                inRetryMode={Boolean(retry.retryTarget)}
                isSequencePlaying={Boolean(sequencePlayback)}
                canRetry={Boolean(displayedMoveForCard)}
                canShowBest={Boolean(
                  displayedMoveForCard &&
                    ((displayedMoveForCard.pvUci && displayedMoveForCard.pvUci.length > 0) ||
                      displayedMoveForCard.bestMoveUci),
                )}
                hasNextImportant={keyMoments.some((p) => p > navBasePly)}
                showActionButtons
                filteredPlies={filteredPlies}
                activeFilter={categoryFilter}
                onClearFilter={() => setCategoryFilter(null)}
                canNext={canGoForward}
                onSelectPly={selectPlyClean}
                onRetry={() => {
                  if (displayedMoveForCard) retry.enterRetryMode(displayedMoveForCard);
                }}
                onToggleBest={handleToggleSequence}
                onNext={goNextPly}
                onNextImportant={jumpNextKeyMoment}
              />
            </>
          )}
        </div>
      </div>

      <ReviewModals
        game={game}
        review={review}
        activePly={activePly}
        isDesktopReview={isDesktopReview}
        readOnlyShared={readOnlyShared}
        isAuthenticated={Boolean(user)}
        categoryFilter={categoryFilter}
        movesModalOpen={movesModalOpen}
        onCloseMovesModal={() => setMovesModalOpen(false)}
        statsModalOpen={statsModalOpen}
        onCloseStatsModal={() => setStatsModalOpen(false)}
        analysisSettingsOpen={analysisSettingsOpen}
        onCloseAnalysisSettings={() => setAnalysisSettingsOpen(false)}
        depthPreset={depthPreset}
        onDepthPresetChange={setDepthPreset}
        analyzing={analyzing}
        onStartAnalysis={(preset) => void startAnalysis(preset)}
        shareModalOpen={shareModalOpen}
        onCloseShareModal={() => setShareModalOpen(false)}
        canIncludeAiInShare={Boolean(ai.cachedReportEntry && ai.hasRealHolisticReport)}
        includeAiInShare={includeAiInShare}
        onIncludeAiInShareChange={setIncludeAiInShare}
        shareBusy={shareBusy}
        shareCopied={shareCopied}
        onPublishShare={() => void handlePublishShare()}
        studyLabRequest={studyLabRequest}
        onCloseStudyLab={() => setStudyLabRequest(null)}
        onStudyLessonSaved={() => setStudyLessonsRefreshKey((k) => k + 1)}
        aiModalOpen={aiModalOpen}
        onOpenAiSettings={() => setAiModalOpen(true)}
        onCloseAiModal={() => setAiModalOpen(false)}
        aiConfig={ai.aiConfig}
        onSaveAiConfig={ai.setAiConfig}
        onSelectPly={selectPlyClean}
        onSelectCategoryFilter={handleSelectCategoryFilter}
      />
      <UnfavoriteConfirmModal
        game={confirmUnfavoriteOpen ? game : null}
        onCancel={() => setConfirmUnfavoriteOpen(false)}
        onConfirm={() => {
          setConfirmUnfavoriteOpen(false);
          applyFavorite(false);
        }}
      />
    </div>
  );
}
