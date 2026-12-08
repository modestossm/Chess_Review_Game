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
  classifyMove,
  evaluateAlternativeAttempt,
  formatScore,
  type BasicGameReview,
  type RetryAttemptEvaluation,
  type ReviewedMove,
} from '@chess/review-core';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { ChessBoard, type BoardArrow } from '../components/ChessBoard';
import { EvalChart } from '../components/EvalChart';
import { MoveList } from '../components/MoveList';
import { PlayerBar } from '../components/PlayerBar';
import { MoveCategoryBadge, ReviewStatsCard } from '../components/ReviewStatsCard';
import { useI18n } from '../i18n/I18nContext';
import {
  analyzeSinglePosition,
  resetEngineWorker,
  runBasicGameReview,
} from '../services/engineService';
import { soundService } from '../services/sound';
import { updateGameReview, type StoredGame } from '../services/storage';

interface ReviewViewProps {
  game: StoredGame;
  onGameUpdated: (updated: StoredGame) => void;
  onBack: () => void;
}

type WorstFilter = 'both' | 'w' | 'b';

function parseUciArrow(uci: string | null): BoardArrow | null {
  if (!uci || uci.length < 4) {
    return null;
  }
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
  };
}

export function ReviewView({ game, onGameUpdated, onBack }: ReviewViewProps) {
  const { t } = useI18n();

  const [review, setReview] = useState<BasicGameReview | undefined>(game.review);
  const [depth, setDepth] = useState<number>(game.review?.depth ?? 8);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: game.moves.length + 1,
  });

  const [activePly, setActivePly] = useState<number>(game.moves.length);
  const [flipped, setFlipped] = useState<boolean>(game.humanColor === 'b');
  const [worstFilter, setWorstFilter] = useState<WorstFilter>(
    game.mode === 'bot' && game.humanColor ? game.humanColor : 'both',
  );

  // "Retry alternative" mode state
  const [retryTarget, setRetryTarget] = useState<ReviewedMove | null>(null);
  const [retryFen, setRetryFen] = useState<string | null>(null);
  const [retryLastMove, setRetryLastMove] = useState<BoardArrow | null>(null);
  const [retryBusy, setRetryBusy] = useState<boolean>(false);
  const [retryEval, setRetryEval] = useState<RetryAttemptEvaluation | null>(null);
  const [retryPlayedSan, setRetryPlayedSan] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const startAnalysis = useCallback(
    async (targetDepth: number) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setAnalyzing(true);
      setProgress({ done: 0, total: game.moves.length + 1 });

      try {
        const result = await runBasicGameReview(game.moves, game.startingFen, {
          depth: targetDepth,
          onProgress: (done, total) => setProgress({ done, total }),
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          return;
        }
        setReview(result);
        await updateGameReview(game.id, result);
        onGameUpdated({ ...game, review: result });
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
    [game, onGameUpdated],
  );

  useEffect(() => {
    setReview(game.review);
    setActivePly(game.moves.length);
    setRetryTarget(null);
    setRetryFen(null);
    setRetryEval(null);
  }, [game.id, game.moves.length, game.review]);

  useEffect(() => {
    if (!game.review && game.moves.length > 0) {
      void startAnalysis(depth);
    }
    return () => {
      abortRef.current?.abort();
    };
    // Only auto-start when opening a game without saved review
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (retryTarget) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        setActivePly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        setActivePly((p) => Math.min(game.moves.length, p + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [game.moves.length, retryTarget]);

  const currentFen = useMemo(() => {
    if (retryFen) {
      return retryFen;
    }
    if (activePly <= 0) {
      return game.startingFen;
    }
    return game.moves[activePly - 1]?.fenAfter ?? game.startingFen;
  }, [activePly, game.moves, game.startingFen, retryFen]);

  const boardPosition = useMemo(() => getBoardPosition(currentFen), [currentFen]);

  const displayedCaptures = useMemo(() => {
    if (retryFen || (activePly === 0 && game.startingFen !== INITIAL_FEN)) {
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

  const displayedMoveForCard = upcomingReviewedMove ?? activeReviewedMove;

  // Show green best-move arrow for the position currently displayed on the board (before upcoming move).
  const bestMoveArrow = useMemo(() => {
    if (!review || retryTarget || !upcomingReviewedMove?.bestMoveUci) {
      return null;
    }
    return parseUciArrow(upcomingReviewedMove.bestMoveUci);
  }, [retryTarget, review, upcomingReviewedMove]);

  const lastMoveHighlight = useMemo(() => {
    if (retryTarget) {
      return retryLastMove;
    }
    const move = activePly > 0 ? game.moves[activePly - 1] : undefined;
    return move ? { from: move.from, to: move.to } : null;
  }, [activePly, game.moves, retryLastMove, retryTarget]);

  const worstMoves = useMemo(() => {
    if (!review) {
      return [];
    }
    if (worstFilter === 'w') {
      return review.worstMovesWhite;
    }
    if (worstFilter === 'b') {
      return review.worstMovesBlack;
    }
    return review.worstMovesAll;
  }, [review, worstFilter]);

  const worstPliesSet = useMemo(() => new Set(worstMoves.map((m) => m.ply)), [worstMoves]);

  const enterRetryMode = (targetMove: ReviewedMove) => {
    setActivePly(targetMove.ply - 1);
    setRetryTarget(targetMove);
    setRetryFen(targetMove.fenBefore);
    setRetryLastMove(null);
    setRetryEval(null);
    setRetryPlayedSan(null);
  };

  const exitRetryMode = () => {
    if (retryTarget) {
      setActivePly(retryTarget.ply);
    }
    setRetryTarget(null);
    setRetryFen(null);
    setRetryLastMove(null);
    setRetryEval(null);
    setRetryPlayedSan(null);
  };

  const handleRetryMove = (move: { from: Square; to: Square; promotion?: PieceType }) => {
    if (!retryTarget || retryBusy) {
      return false;
    }
    const applied = applyMove(retryTarget.fenBefore, move, retryTarget.ply);
    if (!applied) {
      return false;
    }

    soundService.playMove();
    setRetryFen(applied.fenAfter);
    setRetryLastMove({ from: applied.move.from, to: applied.move.to });
    setRetryPlayedSan(applied.move.san);
    setRetryBusy(true);
    setRetryEval(null);

    void (async () => {
      try {
        const analysis = await analyzeSinglePosition(applied.fenAfter, { depth });
        const scoreAfter = analysis.lines[0]?.score ?? { type: 'cp', value: 0 };
        setRetryEval(evaluateAlternativeAttempt(retryTarget, applied.move.uci, scoreAfter));
      } finally {
        setRetryBusy(false);
      }
    })();

    return true;
  };

  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor: Color = flipped ? 'b' : 'w';
  const progressPct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="h-full min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,min(820px,calc(100dvh-186px)))_minmax(380px,460px)] gap-2 lg:gap-4 items-center lg:items-stretch justify-center overflow-hidden">
      {/* Board + navigation (always anchored at top of main) */}
      <div className="w-full max-w-[min(64vw,220px)] sm:max-w-[min(60vw,280px)] lg:max-w-none lg:h-full flex flex-col justify-center gap-1.5 shrink-0">
        <PlayerBar
          name={topColor === 'w' ? game.whiteName : game.blackName}
          color={topColor}
          capturedPieces={
            topColor === 'w'
              ? displayedCaptures.capturedByWhite
              : displayedCaptures.capturedByBlack
          }
          materialAdvantage={
            topColor === 'w'
              ? Math.max(0, boardPosition.materialDiffWhite)
              : Math.max(0, -boardPosition.materialDiffWhite)
          }
          isActiveTurn={boardPosition.turn === topColor}
        />

        <ChessBoard
          fen={currentFen}
          flipped={flipped}
          interactive={Boolean(retryTarget)}
          allowedColor={retryTarget ? retryTarget.color : 'both'}
          allowDrawing={!retryTarget}
          lastMove={lastMoveHighlight}
          bestMoveArrow={bestMoveArrow}
          onMove={handleRetryMove}
          promotionPromptLabel={t.play.choosePromotion}
        />

        <PlayerBar
          name={bottomColor === 'w' ? game.whiteName : game.blackName}
          color={bottomColor}
          capturedPieces={
            bottomColor === 'w'
              ? displayedCaptures.capturedByWhite
              : displayedCaptures.capturedByBlack
          }
          materialAdvantage={
            bottomColor === 'w'
              ? Math.max(0, boardPosition.materialDiffWhite)
              : Math.max(0, -boardPosition.materialDiffWhite)
          }
          isActiveTurn={boardPosition.turn === bottomColor}
        />

        {/* Step controls */}
        {!retryTarget && (
          <div className="shrink-0 grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => setActivePly(0)}
              className="flex items-center justify-center py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <ChevronFirst className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActivePly((p) => Math.max(0, p - 1))}
              className="flex items-center justify-center py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActivePly((p) => Math.min(game.moves.length, p + 1))}
              className="flex items-center justify-center py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActivePly(game.moves.length)}
              className="flex items-center justify-center py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <ChevronLast className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Review sidebar: compact toolbar + stats + graph + worst moves + reduced move list */}
      <div className="w-full flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto lg:overflow-hidden">
        {/* Compact toolbar inside right panel (never pushes board down) */}
        <div className="shrink-0 flex items-center justify-between gap-1.5 rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] px-2.5 py-1.5">
          <button
            type="button"
            onClick={onBack}
            title={t.review.backToGame}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.review.backShort}
          </button>

          <div className="flex items-center gap-1.5">
            <label className="text-[11px] text-stone-500 dark:text-stone-400">
              {t.review.depthLabel}
            </label>
            <select
              value={depth}
              disabled={analyzing}
              onChange={(e) => setDepth(Number(e.target.value))}
              className="rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-1.5 py-1 text-xs"
            >
              <option value={8}>8</option>
              <option value={10}>10</option>
              <option value={12}>12</option>
            </select>
            <button
              type="button"
              disabled={analyzing}
              onClick={() => startAnalysis(depth)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {t.review.reanalyze}
            </button>
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              title={t.play.flipBoard}
              className="p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Analysis progress bar inside right column */}
        {analyzing && (
          <div
            data-testid="review-progress-banner"
            className="shrink-0 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 space-y-1.5"
          >
            <div className="flex items-center justify-between text-xs font-medium">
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
              className="shrink-0 rounded-xl border-2 border-amber-500/70 bg-amber-500/10 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-bold flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
                  {t.review.tryAlternative}: {retryTarget.moveNumber}
                  {retryTarget.color === 'w' ? '.' : '...'} {retryTarget.san}
                </h3>
                <button
                  type="button"
                  data-testid="back-to-review-btn"
                  onClick={exitRetryMode}
                  className="px-2.5 py-1 rounded-lg bg-stone-800 text-white text-xs font-medium cursor-pointer"
                >
                  {t.review.backToReview}
                </button>
              </div>
              <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-200">{t.review.retryPrompt}</p>

              {retryBusy && (
                <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  {t.review.evaluatingAttempt}
                </p>
              )}

              {retryEval && retryPlayedSan && (
                <div
                  data-testid="retry-feedback"
                  className="rounded-lg bg-white/80 dark:bg-stone-900/90 p-2.5 text-xs sm:text-sm space-y-1 border border-stone-300 dark:border-stone-700"
                >
                  <p className="font-semibold">
                    {retryPlayedSan} ({formatScore(retryEval.scoreAfter)})
                  </p>
                  <p className="text-stone-700 dark:text-stone-300">
                    {t.review.attemptOutcome[retryEval.outcome]}
                  </p>
                  <button
                    type="button"
                    onClick={() => enterRetryMode(retryTarget)}
                    className="text-xs text-emerald-600 dark:text-emerald-400 underline mt-0.5 cursor-pointer"
                  >
                    {t.review.tryAlternative}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Accuracy, Category Statistics & Eval Graph */}
          {review && !retryTarget && (
            <>
              <div className="shrink-0">
                <ReviewStatsCard
                  review={review}
                  variant="sidebar"
                  whiteLabel={game.whiteName}
                  blackLabel={game.blackName}
                />
              </div>

              <div className="shrink-0">
                <EvalChart
                  compact
                  points={review.evalGraph}
                  activePly={activePly}
                  worstPlies={worstPliesSet}
                  onSelectPly={(ply) => {
                    setRetryTarget(null);
                    setRetryFen(null);
                    setActivePly(ply);
                  }}
                  footerRight={
                    displayedMoveForCard ? (
                      <>
                        <MoveCategoryBadge
                          compact
                          showLabel={false}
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
                        <span className="text-[11px] text-stone-400">
                          {t.review.bestMove}:{' '}
                          <strong className="font-mono text-emerald-400">
                            {displayedMoveForCard.bestMoveUci ?? '—'}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => enterRetryMode(displayedMoveForCard)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-stone-950 text-[11px] font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          {t.review.tryAlternative}
                        </button>
                      </>
                    ) : undefined
                  }
                />
              </div>

              {/* 3 Worst Moves */}
              <div
                data-testid="worst-moves-card"
                className="shrink-0 rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-2.5 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs sm:text-sm font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                    {t.review.worstThreeTitle}
                  </h2>
                  <div className="flex gap-1 text-[11px]">
                    {(
                      [
                        ['both', t.review.filterBoth],
                        ['w', t.review.filterWhite],
                        ['b', t.review.filterBlack],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setWorstFilter(key)}
                        className={`px-2 py-0.5 rounded border cursor-pointer ${
                          worstFilter === key
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'border-stone-300 dark:border-stone-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {worstMoves.length === 0 ? (
                  <p className="text-xs text-stone-500 dark:text-stone-400">{t.review.noBlunders}</p>
                ) : (
                  <div className="space-y-1">
                    {worstMoves.map((wm) => (
                      <div
                        key={wm.ply}
                        data-testid={`worst-move-${wm.ply}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/70 px-2.5 py-1.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setRetryTarget(null);
                            setRetryFen(null);
                            setActivePly(Math.max(0, wm.ply - 1));
                          }}
                          className="text-left flex-1 flex flex-wrap items-center gap-1.5 cursor-pointer"
                        >
                          <span className="inline-block min-w-[4.75rem] font-mono font-bold text-rose-500">
                            {wm.moveNumber}
                            {wm.color === 'w' ? '.' : '...'} {wm.san}
                          </span>
                          <MoveCategoryBadge
                            compact
                            category={
                              wm.category ??
                              classifyMove({
                                winBefore: wm.winBefore,
                                winAfter: wm.winAfter,
                                winLoss: wm.winLoss,
                                playedBestMove: Boolean(
                                  wm.bestMoveUci && wm.uci === wm.bestMoveUci,
                                ),
                              })
                            }
                          />
                          <span className="text-[11px] text-stone-600 dark:text-stone-400">
                            {t.review.bestMove}:{' '}
                            <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                              {wm.bestMoveUci ?? '—'}
                            </strong>{' '}
                            (-{wm.winLoss}%)
                          </span>
                        </button>
                        <button
                          type="button"
                          data-testid={`retry-worst-${wm.ply}`}
                          onClick={() => enterRetryMode(wm)}
                          className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 hover:bg-amber-500/30 text-[11px] font-semibold cursor-pointer"
                        >
                          {t.review.tryAlternative}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Reduced MoveList box so review summary & graph stay spacious */}
          <div className="hidden lg:flex shrink-0 h-20 xl:h-24 flex-col rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-2 gap-1 overflow-hidden">
            <MoveList
              moves={game.moves}
              activePly={activePly}
              onSelectPly={(ply) => {
                setRetryTarget(null);
                setRetryFen(null);
                setActivePly(ply);
              }}
              emptyText={t.play.noMovesYet}
            />
          </div>
      </div>
    </div>
  );
}
