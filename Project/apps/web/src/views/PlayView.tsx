import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_FEN,
  applyMove,
  applyUciMove,
  exportPgn,
  getBoardPosition,
  getCapturedPiecesFromMoves,
  type Color,
  type GameOverState,
  type MoveRecord,
  type PieceType,
  type Square,
} from '@chess/chess-core';
import { BOT_PROFILES, getBotProfileById } from '@chess/engine-adapter';
import {
  Copy,
  Crown,
  Download,
  Flag,
  Handshake,
  Lightbulb,
  Play,
  RotateCcw,
  RefreshCw,
  Settings,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { BasicGameReview } from '@chess/review-core';
import { ChessBoard, type BoardArrow } from '../components/ChessBoard';
import { MoveList } from '../components/MoveList';
import { PlayerBar } from '../components/PlayerBar';
import { ReviewStatsCard } from '../components/ReviewStatsCard';
import { useAuth } from '../contexts/AuthContext';
import { usePieceStyle } from '../contexts/PieceStyleContext';
import { usePlayerProfile } from '../contexts/PlayerAvatarContext';
import { useI18n } from '../i18n/I18nContext';
import {
  analyzeSinglePosition,
  requestBotMove,
  resetEngineWorker,
  runBasicGameReview,
} from '../services/engineService';
import { soundService } from '../services/sound';
import { saveGame, updateGameReview, type StoredGame } from '../services/storage';
import { syncGameCreated, syncReviewSaved } from '../services/syncService';

type PlayMode = 'bot' | 'pass-and-play';
type ColorChoice = 'w' | 'b' | 'random';

interface PlayViewProps {
  initialFen?: string | null;
  onConsumeInitialFen?: () => void;
  onOpenReview: (game: StoredGame) => void;
  onGameActiveChange?: (active: boolean) => void;
  exitSignal?: number;
}

function createGameId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `game-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

export function PlayView({
  initialFen,
  onConsumeInitialFen,
  onOpenReview,
  onGameActiveChange,
  exitSignal = 0,
}: PlayViewProps) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { profile } = usePlayerProfile();
  const { pieceStyle, setPieceStyle } = usePieceStyle();
  const userRef = useRef(user);
  userRef.current = user;

  const [mode, setMode] = useState<PlayMode>('bot');
  const [selectedBotId, setSelectedBotId] = useState<string>('bot-800');
  const [colorChoice, setColorChoice] = useState<ColorChoice>('w');
  const [humanColor, setHumanColor] = useState<Color>('w');
  const [autoFlip, setAutoFlip] = useState<boolean>(false);
  const [manualFlip, setManualFlip] = useState<boolean>(false);
  const [gameStarted, setGameStarted] = useState<boolean>(() => Boolean(initialFen));
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1280px)').matches : true,
  );

  const [startingFen, setStartingFen] = useState<string>(initialFen ?? INITIAL_FEN);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [inspectPly, setInspectPly] = useState<number | null>(null);
  const [resignedWinner, setResignedWinner] = useState<Color | null>(null);
  const [premove, setPremove] = useState<BoardArrow | null>(null);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [hintBusy, setHintBusy] = useState<boolean>(false);
  const [botThinking, setBotThinking] = useState<boolean>(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [pgnCopied, setPgnCopied] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => soundService.isEnabled());
  const [savedGame, setSavedGame] = useState<StoredGame | null>(null);
  const [gameOverModalOpen, setGameOverModalOpen] = useState<boolean>(false);
  const [postGameReview, setPostGameReview] = useState<BasicGameReview | null>(null);
  const [postGameStatsBusy, setPostGameStatsBusy] = useState<boolean>(false);
  const [postGameStatsProgress, setPostGameStatsProgress] = useState<{
    done: number;
    total: number;
  }>({ done: 0, total: 0 });

  const gameIdRef = useRef<string>(createGameId());
  const botAbortRef = useRef<AbortController | null>(null);
  const hintAbortRef = useRef<AbortController | null>(null);
  const statsAbortRef = useRef<AbortController | null>(null);
  const reviewedGameIdRef = useRef<string | null>(null);
  const persistedRef = useRef<boolean>(false);
  const persistPromiseRef = useRef<Promise<StoredGame | null> | null>(null);
  const premoveRef = useRef<BoardArrow | null>(null);

  useEffect(() => {
    premoveRef.current = premove;
  }, [premove]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const mq = window.matchMedia('(min-width: 1280px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopViewport(e.matches);
    setIsDesktopViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    return () => {
      hintAbortRef.current?.abort();
    };
  }, []);

  const activeProfile = useMemo(() => getBotProfileById(selectedBotId), [selectedBotId]);

  const currentFen = useMemo(() => {
    if (moves.length === 0) {
      return startingFen;
    }
    return moves[moves.length - 1]!.fenAfter;
  }, [moves, startingFen]);

  const displayFen = useMemo(() => {
    if (inspectPly === null || inspectPly >= moves.length) {
      return currentFen;
    }
    if (inspectPly <= 0) {
      return startingFen;
    }
    return moves[inspectPly - 1]?.fenAfter ?? currentFen;
  }, [currentFen, inspectPly, moves, startingFen]);

  const livePosition = useMemo(() => getBoardPosition(currentFen), [currentFen]);
  const displayPosition = useMemo(() => getBoardPosition(displayFen), [displayFen]);

  const effectiveGameOver: GameOverState = useMemo(() => {
    if (resignedWinner) {
      return {
        isOver: true,
        result: resignedWinner === 'w' ? '1-0' : '0-1',
        reason: null,
        winner: resignedWinner,
      };
    }
    return livePosition.gameOver;
  }, [livePosition.gameOver, resignedWinner]);

  const isInspectingHistory = inspectPly !== null && inspectPly < moves.length;

  const startNewGame = useCallback(
    (customFen?: string) => {
      botAbortRef.current?.abort();
      botAbortRef.current = null;
      hintAbortRef.current?.abort();
      hintAbortRef.current = null;
      statsAbortRef.current?.abort();
      statsAbortRef.current = null;
      reviewedGameIdRef.current = null;
      const nextColor: Color =
        colorChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : colorChoice;
      gameIdRef.current = createGameId();
      persistedRef.current = false;
      persistPromiseRef.current = null;
      setHumanColor(nextColor);
      setManualFlip(mode === 'bot' && nextColor === 'b');
      setStartingFen(customFen ?? INITIAL_FEN);
      setMoves([]);
      setInspectPly(null);
      setResignedWinner(null);
      setPremove(null);
      setHintArrow(null);
      setHintBusy(false);
      setBotThinking(false);
      setEngineError(null);
      setSavedGame(null);
      setGameOverModalOpen(false);
      setPostGameReview(null);
      setPostGameStatsBusy(false);
      setPostGameStatsProgress({ done: 0, total: 0 });
      setGameStarted(true);
    },
    [colorChoice, mode],
  );

  const returnToSetup = useCallback(() => {
    botAbortRef.current?.abort();
    botAbortRef.current = null;
    hintAbortRef.current?.abort();
    hintAbortRef.current = null;
    statsAbortRef.current?.abort();
    statsAbortRef.current = null;
    setBotThinking(false);
    setPremove(null);
    setHintArrow(null);
    setHintBusy(false);
    setEngineError(null);
    setGameOverModalOpen(false);
    setGameStarted(false);
  }, []);

  useEffect(() => {
    onGameActiveChange?.(gameStarted);
    return () => {
      onGameActiveChange?.(false);
    };
  }, [gameStarted, onGameActiveChange]);

  const lastExitSignalRef = useRef<number>(exitSignal);
  useEffect(() => {
    if (exitSignal !== lastExitSignalRef.current) {
      lastExitSignalRef.current = exitSignal;
      returnToSetup();
    }
  }, [exitSignal, returnToSetup]);

  useEffect(() => {
    if (initialFen) {
      startNewGame(initialFen);
      onConsumeInitialFen?.();
    }
  }, [initialFen, onConsumeInitialFen, startNewGame]);

  const persistCurrentGame = useCallback(
    async (finalMoves: MoveRecord[], gameOverState: GameOverState): Promise<StoredGame | null> => {
      if (savedGame) {
        return savedGame;
      }
      if (persistPromiseRef.current) {
        return persistPromiseRef.current;
      }
      if (persistedRef.current || finalMoves.length === 0) {
        return null;
      }
      persistedRef.current = true;
      const whiteName =
        mode === 'bot'
          ? humanColor === 'w'
            ? t.play.you
            : `Bot (${activeProfile.elo} Elo)`
          : t.play.player1;
      const blackName =
        mode === 'bot'
          ? humanColor === 'b'
            ? t.play.you
            : `Bot (${activeProfile.elo} Elo)`
          : t.play.player2;

      const pgn = exportPgn({
        moves: finalMoves,
        startingFen,
        headers: {
          Event: 'Chess Review Game',
          White: whiteName,
          Black: blackName,
          Result: gameOverState.result,
        },
        result: gameOverState.result,
      });

      const stored: StoredGame = {
        id: gameIdRef.current,
        createdAt: new Date().toISOString(),
        mode,
        source: 'local',
        whiteName,
        blackName,
        humanColor: mode === 'bot' ? humanColor : undefined,
        botElo: mode === 'bot' ? activeProfile.elo : undefined,
        startingFen,
        finalFen: finalMoves[finalMoves.length - 1]?.fenAfter ?? startingFen,
        pgn,
        moves: finalMoves,
        gameOver: gameOverState,
      };
      const promise = (async () => {
        await saveGame(stored);
        setSavedGame(stored);
        if (userRef.current) {
          const synced = await syncGameCreated(stored);
          setSavedGame(synced);
          return synced;
        }
        return stored;
      })();
      persistPromiseRef.current = promise;
      return promise;
    },
    [
      activeProfile.elo,
      humanColor,
      mode,
      savedGame,
      startingFen,
      t.play.player1,
      t.play.player2,
      t.play.you,
    ],
  );

  const playMoveAudio = useCallback(
    (flags: string, isCheck: boolean, isGameOver: boolean) => {
      if (isGameOver) {
        soundService.playGameEnd();
      } else if (isCheck) {
        soundService.playCheck();
      } else if (flags.includes('k') || flags.includes('q')) {
        soundService.playCastle();
      } else if (flags.includes('c') || flags.includes('e')) {
        soundService.playCapture();
      } else {
        soundService.playMove();
      }
    },
    [],
  );

  const commitMove = useCallback(
    (moveInput: { from: Square; to: Square; promotion?: PieceType }) => {
      if (effectiveGameOver.isOver || isInspectingHistory) {
        return false;
      }
      if (mode === 'bot' && livePosition.turn !== humanColor) {
        return false;
      }

      const applied = applyMove(currentFen, moveInput, moves.length + 1);
      if (!applied) {
        return false;
      }

      const nextMoves = [...moves, applied.move];
      hintAbortRef.current?.abort();
      hintAbortRef.current = null;
      setHintArrow(null);
      setHintBusy(false);
      setMoves(nextMoves);
      setInspectPly(null);
      setPremove(null);
      playMoveAudio(applied.move.flags, applied.isCheck, applied.gameOver.isOver);

      if (applied.gameOver.isOver) {
        void persistCurrentGame(nextMoves, applied.gameOver);
      }
      return true;
    },
    [
      currentFen,
      effectiveGameOver.isOver,
      humanColor,
      isInspectingHistory,
      livePosition.turn,
      mode,
      moves,
      persistCurrentGame,
      playMoveAudio,
    ],
  );

  // Trigger Stockfish bot move when it is the bot's turn
  useEffect(() => {
    if (!gameStarted || mode !== 'bot' || effectiveGameOver.isOver || livePosition.turn === humanColor) {
      return;
    }

    const controller = new AbortController();
    botAbortRef.current = controller;
    setBotThinking(true);
    setEngineError(null);

    void (async () => {
      try {
        const uci = await requestBotMove(currentFen, activeProfile, controller.signal);
        if (controller.signal.aborted || !uci) {
          return;
        }
        const applied = applyUciMove(currentFen, uci, moves.length + 1);
        if (!applied) {
          return;
        }

        let nextMoves = [...moves, applied.move];
        let latestFen = applied.fenAfter;
        let latestGameOver = applied.gameOver;
        playMoveAudio(applied.move.flags, applied.isCheck, applied.gameOver.isOver);

        // Execute queued premove if legal
        const queuedPremove = premoveRef.current;
        if (!latestGameOver.isOver && queuedPremove) {
          const premoveApplied = applyMove(
            latestFen,
            { from: queuedPremove.from, to: queuedPremove.to, promotion: 'q' },
            nextMoves.length + 1,
          );
          setPremove(null);
          if (premoveApplied) {
            nextMoves = [...nextMoves, premoveApplied.move];
            latestFen = premoveApplied.fenAfter;
            latestGameOver = premoveApplied.gameOver;
            playMoveAudio(
              premoveApplied.move.flags,
              premoveApplied.isCheck,
              premoveApplied.gameOver.isOver,
            );
          }
        }

        setMoves(nextMoves);
        setInspectPly(null);
        setHintArrow(null);

        if (latestGameOver.isOver) {
          void persistCurrentGame(nextMoves, latestGameOver);
        }
      } catch (err) {
        if ((err as Error)?.name !== 'EngineAbortedError') {
          setEngineError(t.play.engineError);
          resetEngineWorker();
        }
      } finally {
        if (!controller.signal.aborted) {
          setBotThinking(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [
    activeProfile,
    currentFen,
    effectiveGameOver.isOver,
    gameStarted,
    humanColor,
    livePosition.turn,
    mode,
    moves,
    persistCurrentGame,
    playMoveAudio,
    t.play.engineError,
  ]);

  const persistCurrentGameRef = useRef(persistCurrentGame);
  useEffect(() => {
    persistCurrentGameRef.current = persistCurrentGame;
  }, [persistCurrentGame]);

  useEffect(() => {
    if (effectiveGameOver.isOver) {
      setGameOverModalOpen(true);
    }
  }, [effectiveGameOver.isOver]);

  useEffect(() => {
    if (!gameOverModalOpen) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGameOverModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameOverModalOpen]);

  const gameMetaRef = useRef({ mode, humanColor, botElo: activeProfile.elo });
  gameMetaRef.current = { mode, humanColor, botElo: activeProfile.elo };

  useEffect(() => {
    if (!effectiveGameOver.isOver || moves.length === 0) {
      return;
    }

    const activeGameId = gameIdRef.current;
    if (reviewedGameIdRef.current === activeGameId) {
      return;
    }
    reviewedGameIdRef.current = activeGameId;

    statsAbortRef.current?.abort();
    const controller = new AbortController();
    statsAbortRef.current = controller;

    setPostGameStatsBusy(true);
    setPostGameStatsProgress({ done: 0, total: moves.length + 1 });

    const { mode: gameMode, humanColor: playerColor, botElo } = gameMetaRef.current;

    void (async () => {
      try {
        await persistCurrentGameRef.current(moves, effectiveGameOver);
        const result = await runBasicGameReview(moves, startingFen, {
          depth: 8,
          whiteElo: gameMode === 'bot' && playerColor === 'b' ? botElo : undefined,
          blackElo: gameMode === 'bot' && playerColor === 'w' ? botElo : undefined,
          onProgress: (done, total) => setPostGameStatsProgress({ done, total }),
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          return;
        }
        setPostGameReview(result);
        await updateGameReview(activeGameId, result);
        if (userRef.current) {
          const synced = await syncReviewSaved(activeGameId, result);
          if (synced) {
            setSavedGame((prev) => (prev && prev.id === activeGameId ? synced : prev));
            return;
          }
        }
        setSavedGame((prev) => (prev && prev.id === activeGameId ? { ...prev, review: result } : prev));
      } catch {
        // Ignore aborted analysis or transient worker resets
      } finally {
        if (!controller.signal.aborted) {
          setPostGameStatsBusy(false);
        }
      }
    })();

    return () => {
      controller.abort();
      reviewedGameIdRef.current = null;
    };
  }, [effectiveGameOver, moves, startingFen]);

  const handleResign = () => {
    if (effectiveGameOver.isOver || moves.length === 0) {
      return;
    }
    hintAbortRef.current?.abort();
    hintAbortRef.current = null;
    setHintArrow(null);
    setHintBusy(false);
    const winner: Color =
      mode === 'bot' ? (humanColor === 'w' ? 'b' : 'w') : livePosition.turn === 'w' ? 'b' : 'w';
    setResignedWinner(winner);
    soundService.playGameEnd();
    void persistCurrentGame(moves, {
      isOver: true,
      result: winner === 'w' ? '1-0' : '0-1',
      reason: null,
      winner,
    });
  };

  const canTakeback =
    !effectiveGameOver.isOver &&
    moves.length > 0 &&
    !(mode === 'bot' && moves.length === 1 && moves[0]?.color !== humanColor);

  const handleTakeback = () => {
    if (!canTakeback) {
      return;
    }
    botAbortRef.current?.abort();
    botAbortRef.current = null;
    hintAbortRef.current?.abort();
    hintAbortRef.current = null;
    setBotThinking(false);
    setPremove(null);
    setHintArrow(null);
    setHintBusy(false);
    setInspectPly(null);
    setEngineError(null);

    const dropCount =
      mode === 'bot' && livePosition.turn === humanColor && moves.length >= 2 ? 2 : 1;
    setMoves((prev) => prev.slice(0, Math.max(0, prev.length - dropCount)));
  };

  const canRequestHint =
    !effectiveGameOver.isOver &&
    !isInspectingHistory &&
    !hintBusy &&
    (mode !== 'bot' || (!botThinking && livePosition.turn === humanColor));

  const handleRequestHint = async () => {
    if (hintArrow) {
      setHintArrow(null);
      return;
    }
    if (!canRequestHint) {
      return;
    }
    hintAbortRef.current?.abort();
    const controller = new AbortController();
    hintAbortRef.current = controller;
    setHintBusy(true);
    try {
      const analysis = await analyzeSinglePosition(currentFen, {
        depth: 10,
        multiPv: 1,
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }
      const bestMove = analysis.bestMove;
      if (bestMove && bestMove.length >= 4) {
        setHintArrow({
          from: bestMove.slice(0, 2) as Square,
          to: bestMove.slice(2, 4) as Square,
        });
      }
    } catch {
      // Ignore aborted hint requests
    } finally {
      if (!controller.signal.aborted) {
        setHintBusy(false);
      }
    }
  };

  const buildCurrentPgn = () =>
    exportPgn({
      moves,
      startingFen,
      result: effectiveGameOver.result,
    });

  const handleDownloadPgn = () => {
    const pgn = buildCurrentPgn();
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chess-review-game-${Date.now()}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPgn = async () => {
    const pgn = buildCurrentPgn();
    try {
      await navigator.clipboard.writeText(pgn);
      setPgnCopied(true);
      setTimeout(() => setPgnCopied(false), 2000);
    } catch {
      handleDownloadPgn();
    }
  };

  const handleOpenReview = async () => {
    if (savedGame) {
      onOpenReview(
        savedGame.review || !postGameReview
          ? savedGame
          : { ...savedGame, review: postGameReview },
      );
      return;
    }
    if (moves.length === 0) {
      return;
    }
    const created = await persistCurrentGame(moves, effectiveGameOver);
    if (created) {
      onOpenReview(
        created.review || !postGameReview ? created : { ...created, review: postGameReview },
      );
    }
  };

  const boardFlipped =
    mode === 'pass-and-play' && autoFlip ? livePosition.turn === 'b' : manualFlip;

  const topColor: Color = boardFlipped ? 'w' : 'b';
  const bottomColor: Color = boardFlipped ? 'b' : 'w';

  const resolvedPlayerName = profile.displayName.trim() || user?.displayName?.trim() || t.play.you;

  const getPlayerLabel = (c: Color) => {
    if (mode === 'bot') {
      return c === humanColor ? resolvedPlayerName : `Bot (${activeProfile.elo} Elo)`;
    }
    return c === 'w' ? (profile.displayName.trim() || user?.displayName?.trim() || t.play.player1) : t.play.player2;
  };

  const tierLabel = (tierKey: (typeof BOT_PROFILES)[number]['tierKey']) => {
    switch (tierKey) {
      case 'beginner':
        return t.play.botTierBeginner;
      case 'casual':
        return t.play.botTierCasual;
      case 'club':
        return t.play.botTierClub;
      case 'advanced':
        return t.play.botTierAdvanced;
      case 'master':
        return t.play.botTierMaster;
      case 'grandmaster':
        return t.play.botTierGrandmaster;
    }
  };

  const lastShownMove = useMemo(() => {
    const idx = inspectPly !== null ? inspectPly - 1 : moves.length - 1;
    const m = idx >= 0 ? moves[idx] : undefined;
    return m ? { from: m.from, to: m.to } : null;
  }, [inspectPly, moves]);

  const activePlyForList = inspectPly ?? moves.length;

  const shownMoves = useMemo(
    () => (inspectPly !== null ? moves.slice(0, inspectPly) : moves),
    [inspectPly, moves],
  );

  const displayedCaptures = useMemo(() => {
    if (shownMoves.length === 0 && startingFen !== INITIAL_FEN) {
      return {
        capturedByWhite: displayPosition.capturedByWhite,
        capturedByBlack: displayPosition.capturedByBlack,
      };
    }
    return getCapturedPiecesFromMoves(shownMoves);
  }, [displayPosition.capturedByBlack, displayPosition.capturedByWhite, shownMoves, startingFen]);

  const reasonLabel = resignedWinner
    ? t.play.reason.resignation
    : effectiveGameOver.reason
      ? t.play.reason[effectiveGameOver.reason]
      : '';

  if (!gameStarted) {
    const previewFlipped = mode === 'bot' ? colorChoice === 'b' : manualFlip;

    return (
      <div className="h-full min-h-0 px-2 sm:px-0 flex flex-col md:grid md:grid-cols-[minmax(0,min(640px,calc(100dvh-140px)))_minmax(320px,420px)] lg:grid-cols-[minmax(0,min(760px,calc(100dvh-140px)))_minmax(360px,440px)] gap-3 md:gap-6 items-center justify-center overflow-hidden">
        {/* Live board preview */}
        <div className="w-full max-w-[min(56vw,190px)] sm:max-w-[min(56vw,250px)] md:max-w-none shrink-0 pointer-events-none select-none">
          <ChessBoard
            fen={INITIAL_FEN}
            flipped={previewFlipped}
            interactive={false}
            allowedColor="w"
            onMove={() => {}}
            promotionPromptLabel={t.play.choosePromotion}
          />
        </div>

        {/* Dedicated Initial Setup Screen Card */}
        <div
          data-testid="play-setup-card"
          className="w-full max-w-md md:max-w-none rounded-2xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-3 sm:p-5 space-y-3 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                {t.play.setupTitle}
              </p>
              <h2 className="text-sm sm:text-base font-bold text-stone-900 dark:text-stone-100">
                {t.play.modeTitle}
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !soundEnabled;
                  soundService.setEnabled(next);
                  setSoundEnabled(next);
                }}
                title={soundEnabled ? t.sound.on : t.sound.off}
                className="p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setManualFlip((f) => !f)}
                title={t.play.flipBoard}
                className="p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="mode-bot"
              onClick={() => setMode('bot')}
              className={`px-2.5 py-2 rounded-lg text-xs sm:text-sm font-medium border transition cursor-pointer ${
                mode === 'bot'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              {t.play.vsBot}
            </button>
            <button
              type="button"
              data-testid="mode-pass-and-play"
              onClick={() => setMode('pass-and-play')}
              className={`px-2.5 py-2 rounded-lg text-xs sm:text-sm font-medium border transition cursor-pointer ${
                mode === 'pass-and-play'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              <span className="sm:hidden">{t.play.passAndPlayShort}</span>
              <span className="hidden sm:inline">{t.play.passAndPlay}</span>
            </button>
          </div>

          {mode === 'bot' ? (
            <div className="space-y-2.5">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-stone-600 dark:text-stone-300">
                    {t.play.botElo}
                  </span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {activeProfile.elo} Elo · {tierLabel(activeProfile.tierKey)}
                  </span>
                </div>
                <select
                  aria-label={t.play.botElo}
                  data-testid="bot-elo-select"
                  value={selectedBotId}
                  onChange={(e) => setSelectedBotId(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-2.5 py-2 text-xs sm:text-sm"
                >
                  {BOT_PROFILES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.elo} Elo — {tierLabel(p.tierKey)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-600 dark:text-stone-300 shrink-0">
                  {t.play.yourColor}
                </span>
                <div className="grid grid-cols-3 gap-1.5 flex-1">
                  {(['w', 'b', 'random'] as const).map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      onClick={() => setColorChoice(choice)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                        colorChoice === choice
                          ? 'bg-stone-800 text-white dark:bg-stone-100 dark:text-stone-900 border-transparent'
                          : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                      }`}
                    >
                      {choice === 'w'
                        ? t.play.colorWhite
                        : choice === 'b'
                          ? t.play.colorBlack
                          : t.play.colorRandom}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <label className="flex items-center gap-2 text-xs sm:text-sm cursor-pointer py-1">
              <input
                type="checkbox"
                checked={autoFlip}
                onChange={(e) => setAutoFlip(e.target.checked)}
                className="rounded accent-emerald-600"
              />
              <span>{t.play.autoFlip}</span>
            </label>
          )}

          <div className="pt-2 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-stone-600 dark:text-stone-300 shrink-0">
              {t.pieceStyle.label}
            </span>
            <div className="grid grid-cols-3 gap-1.5 flex-1">
              {(['modern', 'classic', 'sculpted'] as const).map((styleOption) => (
                <button
                  key={styleOption}
                  type="button"
                  data-testid={`piece-style-${styleOption}`}
                  onClick={() => setPieceStyle(styleOption)}
                  className={`px-1.5 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap truncate transition cursor-pointer ${
                    pieceStyle === styleOption
                      ? 'bg-stone-800 text-white dark:bg-stone-100 dark:text-stone-900 border-transparent'
                      : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                >
                  {t.pieceStyle[styleOption]}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            data-testid="new-game-btn"
            onClick={() => startNewGame()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition shadow-sm cursor-pointer"
          >
            <Play className="w-4 h-4" />
            {t.play.startGame}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 flex flex-col md:grid md:grid-cols-[minmax(0,min(760px,calc(100dvh-176px)))_minmax(260px,360px)] lg:grid-cols-[minmax(0,min(880px,calc(100dvh-176px)))_minmax(300px,400px)] md:grid-rows-[minmax(0,auto)] md:content-center gap-2 md:gap-4 items-center md:items-stretch justify-center overflow-hidden">
      {/* Board column */}
      <div
        data-testid="play-board-column"
        className="w-full max-w-[calc(100dvh-240px)] md:max-w-none flex flex-col justify-start gap-1.5 shrink-0 relative"
      >
        <div className="px-2 sm:px-0">
          <PlayerBar
            name={getPlayerLabel(topColor)}
            color={topColor}
            avatarKind={
              mode === 'bot' ? (topColor === humanColor ? 'human' : 'bot') : topColor === 'w' ? 'human' : 'guest'
            }
            botElo={activeProfile.elo}
            capturedPieces={
              topColor === 'w'
                ? displayedCaptures.capturedByWhite
                : displayedCaptures.capturedByBlack
            }
            materialAdvantage={
              topColor === 'w'
                ? Math.max(0, displayPosition.materialDiffWhite)
                : Math.max(0, -displayPosition.materialDiffWhite)
            }
            isActiveTurn={!effectiveGameOver.isOver && livePosition.turn === topColor}
            subtitle={
              mode === 'bot' && topColor !== humanColor && botThinking
                ? t.play.botThinking
                : undefined
            }
          />
        </div>

        <ChessBoard
          fen={displayFen}
          flipped={boardFlipped}
          interactive={!effectiveGameOver.isOver && !isInspectingHistory}
          allowedColor={mode === 'bot' ? humanColor : 'both'}
          canPremove={false}
          lastMove={lastShownMove}
          bestMoveArrow={hintArrow}
          premove={premove}
          onPremoveChange={setPremove}
          onMove={commitMove}
          promotionPromptLabel={t.play.choosePromotion}
        />

        <div className="px-2 sm:px-0">
          <PlayerBar
            name={getPlayerLabel(bottomColor)}
            color={bottomColor}
            avatarKind={
              mode === 'bot'
                ? bottomColor === humanColor
                  ? 'human'
                  : 'bot'
                : bottomColor === 'w'
                  ? 'human'
                  : 'guest'
            }
            botElo={activeProfile.elo}
            capturedPieces={
              bottomColor === 'w'
                ? displayedCaptures.capturedByWhite
                : displayedCaptures.capturedByBlack
            }
            materialAdvantage={
              bottomColor === 'w'
                ? Math.max(0, displayPosition.materialDiffWhite)
                : Math.max(0, -displayPosition.materialDiffWhite)
            }
            isActiveTurn={!effectiveGameOver.isOver && livePosition.turn === bottomColor}
            subtitle={
              mode === 'bot' && bottomColor !== humanColor && botThinking
                ? t.play.botThinking
                : undefined
            }
          />
        </div>

        {(premove || engineError) && (
          <div className="pointer-events-none absolute bottom-10 left-1/2 -translate-x-1/2 z-30 w-max max-w-[92%] rounded-full bg-stone-900/90 px-3 py-1 text-center shadow">
            {engineError ? (
              <p className="text-[11px] text-red-400 font-medium">{engineError}</p>
            ) : (
              <p className="text-[11px] text-rose-300">{t.play.premoveQueued}</p>
            )}
          </div>
        )}
      </div>

      {/* Active Game Moves Column (no setup options here) */}
      <div
        data-testid="play-moves-panel"
        className="w-full px-2 sm:px-0 flex-1 min-h-0 md:flex-none md:relative md:h-full"
      >
        <div className="h-full md:absolute md:inset-0 flex flex-col gap-2 overflow-hidden">
          {/* Slim summary strip when Game Over modal is dismissed */}
          {effectiveGameOver.isOver && !gameOverModalOpen && (
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-emerald-500/50 bg-emerald-500/10">
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">
                  {effectiveGameOver.winner === 'w'
                    ? t.play.winnerWhite
                    : effectiveGameOver.winner === 'b'
                      ? t.play.winnerBlack
                      : t.play.draw}{' '}
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                    ({effectiveGameOver.result})
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="reopen-game-over-modal-btn"
                  onClick={() => setGameOverModalOpen(true)}
                  className="px-2.5 py-1 rounded-lg border border-emerald-500/40 bg-white/80 dark:bg-stone-900/80 hover:bg-emerald-500/15 text-xs font-semibold cursor-pointer"
                >
                  {t.play.viewSummary}
                </button>
                <button
                  type="button"
                  onClick={handleOpenReview}
                  disabled={moves.length === 0}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  {t.play.reviewGame}
                </button>
              </div>
            </div>
          )}

          {/* Full-height Move List Card */}
          <div className="flex flex-1 min-h-0 flex-col rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-2.5 sm:p-3 gap-2 shadow-sm overflow-hidden">
            <div className="shrink-0 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 truncate">
                  {t.play.movesTitle}
                </h3>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  {effectiveGameOver.isOver
                    ? effectiveGameOver.result
                    : mode === 'bot'
                      ? livePosition.turn === humanColor
                        ? t.play.yourTurn
                        : t.play.botThinking
                      : livePosition.turn === 'w'
                        ? t.play.whiteTurn
                        : t.play.blackTurn}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const next = !soundEnabled;
                    soundService.setEnabled(next);
                    setSoundEnabled(next);
                  }}
                  title={soundEnabled ? t.sound.on : t.sound.off}
                  className="p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setManualFlip((f) => !f)}
                  title={t.play.flipBoard}
                  className="p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                {isDesktopViewport && (
                  <button
                    type="button"
                    data-testid="open-setup-btn"
                    onClick={returnToSetup}
                    title={t.play.changeOptions}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t.play.changeOptions}</span>
                  </button>
                )}
              </div>
            </div>

            <MoveList
              moves={moves}
              activePly={activePlyForList}
              onSelectPly={(ply) => setInspectPly(ply >= moves.length ? null : ply)}
              emptyText={t.play.noMovesYet}
            />

            {isDesktopViewport ? (
              <div className="shrink-0 flex flex-wrap gap-1.5 pt-1 border-t border-stone-200 dark:border-stone-800">
                <button
                  type="button"
                  data-testid="resign-btn"
                  disabled={effectiveGameOver.isOver || moves.length === 0}
                  onClick={handleResign}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-red-500/10 hover:text-red-500 disabled:opacity-40 text-xs font-medium transition cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {t.play.resign}
                </button>
                <button
                  type="button"
                  disabled={moves.length === 0}
                  onClick={handleExportPgn}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 text-xs font-medium transition cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {pgnCopied ? t.play.pgnCopied : t.play.exportPgn}
                </button>
                {moves.length > 0 && !effectiveGameOver.isOver && (
                  <button
                    type="button"
                    onClick={handleOpenReview}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium whitespace-nowrap transition cursor-pointer"
                  >
                    {t.play.reviewGame}
                  </button>
                )}
              </div>
            ) : (
              <div
                data-testid="mobile-tablet-play-footer"
                className="shrink-0 flex flex-col gap-2 pt-2 border-t border-stone-200 dark:border-stone-800"
              >
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    data-testid="resign-btn"
                    title={t.play.resign}
                    aria-label={t.play.resign}
                    disabled={effectiveGameOver.isOver || moves.length === 0}
                    onClick={handleResign}
                    className="h-11 sm:h-12 rounded-xl flex items-center justify-center bg-stone-200/90 hover:bg-stone-300/90 dark:bg-[#383633] dark:hover:bg-[#44423e] border border-stone-300/80 dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_4px_rgba(0,0,0,0.22)] text-stone-800 dark:text-[#d8d5ce] active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    <Flag className="w-5 h-5 fill-current" />
                  </button>
                  <button
                    type="button"
                    data-testid="takeback-btn"
                    title={t.play.takeback}
                    aria-label={t.play.takeback}
                    disabled={!canTakeback}
                    onClick={handleTakeback}
                    className="h-11 sm:h-12 rounded-xl flex items-center justify-center bg-stone-200/90 hover:bg-stone-300/90 dark:bg-[#383633] dark:hover:bg-[#44423e] border border-stone-300/80 dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_4px_rgba(0,0,0,0.22)] text-stone-800 dark:text-[#d8d5ce] active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    <Undo2 className="w-5 h-5 stroke-[2.4]" />
                  </button>
                  <button
                    type="button"
                    data-testid="hint-btn"
                    title={t.play.hint}
                    aria-label={t.play.hint}
                    disabled={!canRequestHint}
                    onClick={() => void handleRequestHint()}
                    className={`h-11 sm:h-12 rounded-xl flex items-center justify-center border shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_4px_rgba(0,0,0,0.22)] active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer ${
                      hintArrow
                        ? 'bg-amber-500/25 border-amber-500/60 text-amber-500 dark:text-amber-300'
                        : 'bg-stone-200/90 hover:bg-stone-300/90 dark:bg-[#383633] dark:hover:bg-[#44423e] border-stone-300/80 dark:border-white/10 text-stone-800 dark:text-[#d8d5ce]'
                    }`}
                  >
                    <Lightbulb
                      className={`w-5 h-5 ${hintBusy ? 'animate-pulse text-amber-400' : ''} ${
                        hintArrow ? 'fill-current' : ''
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center gap-4 px-1 pt-0.5">
                  <button
                    type="button"
                    data-testid="share-pgn-btn"
                    title={pgnCopied ? t.play.pgnCopied : t.play.sharePgn}
                    aria-label={t.play.sharePgn}
                    disabled={moves.length === 0}
                    onClick={() => void handleExportPgn()}
                    className={`p-1 rounded transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      pgnCopied
                        ? 'text-emerald-500'
                        : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-100'
                    }`}
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-testid="download-pgn-btn"
                    title={t.play.downloadPgn}
                    aria-label={t.play.downloadPgn}
                    disabled={moves.length === 0}
                    onClick={handleDownloadPgn}
                    className="p-1 rounded text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-100 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-testid="open-setup-btn"
                    title={t.play.changeOptions}
                    aria-label={t.play.changeOptions}
                    onClick={returnToSetup}
                    className="p-1 rounded text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-100 transition cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Centered Post-Game Summary & Statistics Modal */}
      {effectiveGameOver.isOver && gameOverModalOpen && (() => {
        const isDraw = effectiveGameOver.winner === null;
        const isBotLoss = mode === 'bot' && !isDraw && effectiveGameOver.winner !== humanColor;

        const heroGradient = isDraw
          ? 'from-amber-500/15 via-stone-500/10 to-transparent border-amber-500/30'
          : isBotLoss
            ? 'from-rose-500/20 via-red-500/10 to-transparent border-rose-500/35'
            : 'from-emerald-500/20 via-teal-500/10 to-transparent border-emerald-500/35';

        const heroBadgeColor = isDraw
          ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border-amber-500/40'
          : isBotLoss
            ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300 border-rose-500/40'
            : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border-emerald-500/40';

        const HeroIcon = isDraw ? Handshake : isBotLoss ? Swords : Crown;

        return (
          <div
            onClick={() => setGameOverModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-3"
          >
            <div
              role="dialog"
              aria-modal="true"
              data-testid="game-over-card"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1f1d1a] shadow-2xl"
            >
              {/* Checkmate / End-of-Game Hero Banner */}
              <div className={`relative bg-gradient-to-b ${heroGradient} border-b px-5 pt-4 pb-3.5`}>
                <button
                  type="button"
                  data-testid="close-game-over-modal-btn"
                  aria-label={t.play.closeModal}
                  onClick={() => setGameOverModalOpen(false)}
                  className="absolute top-3 right-3 p-1.5 rounded-lg text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-black/10 dark:hover:bg-white/10 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-3 pr-7">
                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${heroBadgeColor}`}
                  >
                    <HeroIcon className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${heroBadgeColor}`}
                      >
                        {reasonLabel}
                      </span>
                      <span className="text-xs font-mono font-bold text-stone-500 dark:text-stone-400">
                        {effectiveGameOver.result === '1/2-1/2' ? '½ - ½' : effectiveGameOver.result}
                      </span>
                    </div>
                    <h3 className="text-lg sm:text-xl font-extrabold tracking-tight mt-0.5 truncate">
                      {effectiveGameOver.winner === 'w'
                        ? t.play.winnerWhite
                        : effectiveGameOver.winner === 'b'
                          ? t.play.winnerBlack
                          : t.play.draw}
                    </h3>
                  </div>
                </div>
              </div>

              {/* Post-game statistics body */}
              <div className="p-4 space-y-3">
                {postGameStatsBusy && !postGameReview && (
                  <div
                    data-testid="post-game-stats-loading"
                    className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/70 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs font-medium text-stone-600 dark:text-stone-300">
                      <span>{t.review.calculatingStats}</span>
                      <span className="font-mono font-bold">
                        {postGameStatsProgress.done}/{postGameStatsProgress.total}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-150"
                        style={{
                          width: `${
                            postGameStatsProgress.total > 0
                              ? Math.round(
                                  (postGameStatsProgress.done / postGameStatsProgress.total) * 100,
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {postGameReview && (
                  <ReviewStatsCard
                    review={postGameReview}
                    variant="modal"
                    whiteLabel={getPlayerLabel('w')}
                    blackLabel={getPlayerLabel('b')}
                  />
                )}

                {/* Modal action buttons */}
                <div className="space-y-2 pt-0.5">
                  <button
                    type="button"
                    data-testid="review-finished-game-btn"
                    onClick={handleOpenReview}
                    disabled={moves.length === 0}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold whitespace-nowrap transition shadow-sm cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    {t.play.reviewGame}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="play-again-btn"
                      onClick={() => startNewGame()}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs sm:text-sm font-medium whitespace-nowrap transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      {t.play.playAgain}
                    </button>
                    <button
                      type="button"
                      disabled={moves.length === 0}
                      onClick={handleExportPgn}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 text-xs sm:text-sm font-medium whitespace-nowrap transition cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      {pgnCopied ? t.play.pgnCopied : t.play.exportPgn}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
