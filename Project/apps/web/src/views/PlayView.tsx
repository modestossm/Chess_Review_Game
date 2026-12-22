import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_FEN,
  applyMove,
  applyUciMove,
  exportPgn,
  getBoardPosition,
  type Color,
  type GameOverState,
  type MoveRecord,
  type PieceType,
  type Square,
} from '@chess/chess-core';
import { getBotProfileById } from '@chess/engine-adapter';
import type { BasicGameReview } from '@chess/review-core';
import {
  Copy,
  Download,
  Flag,
  Lightbulb,
  ListOrdered,
  RefreshCw,
  Settings,
  Share2,
  SlidersHorizontal,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ChessBoard, type BoardArrow } from '../components/ChessBoard';
import { CompactMoveStrip } from '../components/CompactMoveStrip';
import { MoveList } from '../components/MoveList';
import { PlayerBar } from '../components/PlayerBar';
import { Button, Card, Modal } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { usePieceStyle } from '../contexts/PieceStyleContext';
import { usePlayerProfile } from '../contexts/PlayerAvatarContext';
import {
  advanceSelectedBotAfterVictory,
  readSelectedBotId,
  recordBotVictory,
  writeSelectedBotId,
} from '../features/bots/botVictories';
import { GameOverModal } from '../features/play/GameOverModal';
import { PlaySetupCard, type ColorChoice, type PlayMode } from '../features/play/PlaySetupCard';
import { useClipboardFeedback } from '../hooks/useClipboardFeedback';
import { useDisplayedCaptures } from '../hooks/useDisplayedCaptures';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useMoveSound } from '../hooks/useMoveSound';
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
import {
  createLocalGameId,
  downloadTextFile,
  resolvePlayerDisplayName,
} from '../utils/chessDisplay';

interface PlayViewProps {
  initialFen?: string | null;
  onConsumeInitialFen?: () => void;
  onOpenReview: (game: StoredGame) => void;
  onGameActiveChange?: (active: boolean) => void;
  exitSignal?: number;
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
  const isDesktopViewport = useMediaQuery('(min-width: 1280px)', true);
  const isCompactMobile = useMediaQuery('(max-width: 767px) and (max-height: 720px)', false);
  const { copied: pgnCopied, copy: copyPgn } = useClipboardFeedback();
  const playMoveSound = useMoveSound();
  const userRef = useRef(user);
  userRef.current = user;

  const [mode, setMode] = useState<PlayMode>('bot');
  const [selectedBotId, setSelectedBotId] = useState<string>(() => readSelectedBotId());
  const [colorChoice, setColorChoice] = useState<ColorChoice>('w');
  const [humanColor, setHumanColor] = useState<Color>('w');
  const [autoFlip, setAutoFlip] = useState(false);
  const [manualFlip, setManualFlip] = useState(false);
  const [gameStarted, setGameStarted] = useState(() => Boolean(initialFen));

  const [startingFen, setStartingFen] = useState(initialFen ?? INITIAL_FEN);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [inspectPly, setInspectPly] = useState<number | null>(null);
  const [resignedWinner, setResignedWinner] = useState<Color | null>(null);
  const [premove, setPremove] = useState<BoardArrow | null>(null);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const [botThinking, setBotThinking] = useState(false);
  const [botRetryNonce, setBotRetryNonce] = useState(0);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(() => soundService.isEnabled());
  const [savedGame, setSavedGame] = useState<StoredGame | null>(null);
  const [movesModalOpen, setMovesModalOpen] = useState(false);
  const [gameOverModalOpen, setGameOverModalOpen] = useState(false);
  const [postGameReview, setPostGameReview] = useState<BasicGameReview | null>(null);
  const [postGameStatsBusy, setPostGameStatsBusy] = useState(false);
  const [postGameStatsProgress, setPostGameStatsProgress] = useState({ done: 0, total: 0 });

  const gameIdRef = useRef(createLocalGameId());
  const botAbortRef = useRef<AbortController | null>(null);
  const hintAbortRef = useRef<AbortController | null>(null);
  const statsAbortRef = useRef<AbortController | null>(null);
  const reviewedGameIdRef = useRef<string | null>(null);
  const persistedRef = useRef(false);
  const persistPromiseRef = useRef<Promise<StoredGame | null> | null>(null);
  const premoveRef = useRef<BoardArrow | null>(null);

  useEffect(() => {
    premoveRef.current = premove;
  }, [premove]);

  useEffect(() => {
    return () => {
      hintAbortRef.current?.abort();
    };
  }, []);

  const activeProfile = useMemo(() => getBotProfileById(selectedBotId), [selectedBotId]);

  const currentFen = moves.length === 0 ? startingFen : moves[moves.length - 1]!.fenAfter;
  const displayFen = useMemo(() => {
    if (inspectPly === null || inspectPly >= moves.length) return currentFen;
    if (inspectPly <= 0) return startingFen;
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

  const toggleSound = () => {
    const next = !soundEnabled;
    soundService.setEnabled(next);
    setSoundEnabled(next);
  };

  const handleSelectBotId = useCallback((botId: string) => {
    setSelectedBotId(writeSelectedBotId(botId));
  }, []);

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
      gameIdRef.current = createLocalGameId();
      persistedRef.current = false;
      persistPromiseRef.current = null;
      setSelectedBotId(readSelectedBotId());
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
    setSelectedBotId(readSelectedBotId());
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

  const lastExitSignalRef = useRef(exitSignal);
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
      if (savedGame) return savedGame;
      if (persistPromiseRef.current) return persistPromiseRef.current;
      if (persistedRef.current || finalMoves.length === 0) return null;

      persistedRef.current = true;
      if (mode === 'bot' && gameOverState.winner && gameOverState.winner === humanColor) {
        recordBotVictory(activeProfile.elo);
        advanceSelectedBotAfterVictory(activeProfile.id);
      }
      const botsMap = t.play.botSelector.bots as Record<string, { name: string; tagline: string }>;
      const botDisplayName = `${botsMap[activeProfile.id]?.name ?? 'Bot'} (${activeProfile.elo} Elo)`;
      const whiteName =
        mode === 'bot'
          ? humanColor === 'w'
            ? t.play.you
            : botDisplayName
          : t.play.player1;
      const blackName =
        mode === 'bot'
          ? humanColor === 'b'
            ? t.play.you
            : botDisplayName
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
      activeProfile.id,
      humanColor,
      mode,
      savedGame,
      startingFen,
      t.play.botSelector.bots,
      t.play.player1,
      t.play.player2,
      t.play.you,
    ],
  );

  const commitMove = useCallback(
    (moveInput: { from: Square; to: Square; promotion?: PieceType }) => {
      if (effectiveGameOver.isOver || isInspectingHistory) return false;
      if (mode === 'bot' && livePosition.turn !== humanColor) return false;

      const applied = applyMove(currentFen, moveInput, moves.length + 1);
      if (!applied) return false;

      const nextMoves = [...moves, applied.move];
      hintAbortRef.current?.abort();
      hintAbortRef.current = null;
      setHintArrow(null);
      setHintBusy(false);
      setMoves(nextMoves);
      setInspectPly(null);
      setPremove(null);
      playMoveSound(applied.move, applied.gameOver.isOver);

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
      playMoveSound,
    ],
  );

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
        if (controller.signal.aborted || !uci) return;
        const applied = applyUciMove(currentFen, uci, moves.length + 1);
        if (!applied) return;

        let nextMoves = [...moves, applied.move];
        let latestFen = applied.fenAfter;
        let latestGameOver = applied.gameOver;
        playMoveSound(applied.move, applied.gameOver.isOver);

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
            playMoveSound(premoveApplied.move, premoveApplied.gameOver.isOver);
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
    botRetryNonce,
    currentFen,
    effectiveGameOver.isOver,
    gameStarted,
    humanColor,
    livePosition.turn,
    mode,
    moves,
    persistCurrentGame,
    playMoveSound,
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

  const gameMetaRef = useRef({ mode, humanColor, botElo: activeProfile.elo });
  gameMetaRef.current = { mode, humanColor, botElo: activeProfile.elo };

  useEffect(() => {
    if (!effectiveGameOver.isOver || moves.length === 0) return;

    const activeGameId = gameIdRef.current;
    if (reviewedGameIdRef.current === activeGameId) return;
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
        if (controller.signal.aborted) return;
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
    if (effectiveGameOver.isOver || moves.length === 0) return;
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
    if (!canTakeback) return;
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
    if (!canRequestHint) return;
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
      if (controller.signal.aborted) return;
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
    exportPgn({ moves, startingFen, result: effectiveGameOver.result });

  const handleDownloadPgn = () => {
    downloadTextFile(
      `chess-review-game-${Date.now()}.pgn`,
      buildCurrentPgn(),
      'application/x-chess-pgn',
    );
  };

  const handleExportPgn = async () => {
    const ok = await copyPgn(buildCurrentPgn());
    if (!ok) {
      handleDownloadPgn();
    }
  };

  const handleOpenReview = async () => {
    if (savedGame) {
      onOpenReview(
        savedGame.review || !postGameReview ? savedGame : { ...savedGame, review: postGameReview },
      );
      return;
    }
    if (moves.length === 0) return;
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

  const resolvedPlayerName = resolvePlayerDisplayName(
    profile.displayName,
    user?.displayName,
    t.play.you,
  );
  const botsMap = t.play.botSelector.bots as Record<string, { name: string; tagline: string }>;
  const activeBotDisplayName = `${botsMap[activeProfile.id]?.name ?? 'Bot'} (${activeProfile.elo} Elo)`;

  const getPlayerLabel = (c: Color) => {
    if (mode === 'bot') {
      return c === humanColor ? resolvedPlayerName : activeBotDisplayName;
    }
    return c === 'w'
      ? resolvePlayerDisplayName(profile.displayName, user?.displayName, t.play.player1)
      : t.play.player2;
  };

  const lastShownMove = useMemo(() => {
    const idx = inspectPly !== null ? inspectPly - 1 : moves.length - 1;
    const m = idx >= 0 ? moves[idx] : undefined;
    return m ? { from: m.from, to: m.to } : null;
  }, [inspectPly, moves]);

  const activePlyForList = inspectPly ?? moves.length;
  const displayedCaptures = useDisplayedCaptures(moves, displayPosition, {
    activePly: inspectPly,
    startingFen,
  });

  const reasonLabel = resignedWinner
    ? t.play.reason.resignation
    : effectiveGameOver.reason
      ? t.play.reason[effectiveGameOver.reason]
      : '';

  const turnStatusText = effectiveGameOver.isOver
    ? effectiveGameOver.result
    : mode === 'bot'
      ? livePosition.turn === humanColor
        ? t.play.yourTurn
        : t.play.botThinking
      : livePosition.turn === 'w'
        ? t.play.whiteTurn
        : t.play.blackTurn;

  if (!gameStarted) {
    return (
      <PlaySetupCard
        mode={mode}
        onModeChange={setMode}
        selectedBotId={selectedBotId}
        onSelectBotId={handleSelectBotId}
        activeProfile={activeProfile}
        colorChoice={colorChoice}
        onColorChoiceChange={setColorChoice}
        autoFlip={autoFlip}
        onAutoFlipChange={setAutoFlip}
        manualFlip={manualFlip}
        onToggleManualFlip={() => setManualFlip((f) => !f)}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
        pieceStyle={pieceStyle}
        onPieceStyleChange={setPieceStyle}
        onStartGame={() => startNewGame()}
      />
    );
  }

  return (
    <div className="h-full min-h-0 flex flex-col md:grid md:grid-cols-[minmax(0,min(760px,calc(100dvh-176px)))_minmax(260px,360px)] lg:grid-cols-[minmax(0,min(920px,calc(100dvh-176px)))_minmax(300px,400px)] md:grid-rows-[minmax(0,auto)] md:content-center gap-1.5 [@media(min-height:720px)]:gap-2 md:gap-4 items-center md:items-stretch justify-center overflow-hidden">
      <div
        data-testid="play-board-column"
        className="w-full max-w-[min(100vw,calc(100dvh-262px))] max-md:[@media(min-height:720px)]:max-w-[calc(100dvh-240px)] md:max-w-none flex flex-col justify-start gap-1 [@media(min-height:720px)]:gap-1.5 shrink-0 relative"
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
              topColor === 'w' ? displayedCaptures.capturedByWhite : displayedCaptures.capturedByBlack
            }
            materialAdvantage={
              topColor === 'w'
                ? Math.max(0, displayPosition.materialDiffWhite)
                : Math.max(0, -displayPosition.materialDiffWhite)
            }
            isActiveTurn={!effectiveGameOver.isOver && livePosition.turn === topColor}
            subtitle={
              mode === 'bot' && topColor !== humanColor && botThinking ? t.play.botThinking : undefined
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
              bottomColor === 'w' ? displayedCaptures.capturedByWhite : displayedCaptures.capturedByBlack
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
          <div
            className={`${
              engineError ? 'pointer-events-auto' : 'pointer-events-none'
            } absolute bottom-10 left-1/2 -translate-x-1/2 z-30 w-max max-w-[92%] rounded-full bg-surface-card/95 border border-line-strong px-3 py-1 text-center shadow-sm flex items-center gap-2`}
          >
            {engineError ? (
              <>
                <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                  {engineError}
                </p>
                <button
                  type="button"
                  data-testid="retry-bot-move-btn"
                  onClick={() => {
                    resetEngineWorker();
                    setEngineError(null);
                    setBotRetryNonce((n) => n + 1);
                  }}
                  className="shrink-0 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  {t.play.engineRetry}
                </button>
              </>
            ) : (
              <p className="text-[11px] text-stone-700 dark:text-stone-200 font-medium">
                {t.play.premoveQueued}
              </p>
            )}
          </div>
        )}
      </div>

      <div
        data-testid="play-moves-panel"
        className="w-full px-2 sm:px-0 flex-1 min-h-0 md:flex-none md:relative md:h-full"
      >
        <div className="h-full md:absolute md:inset-0 flex flex-col gap-1.5 [@media(min-height:720px)]:gap-2 overflow-hidden">
          {!isCompactMobile && effectiveGameOver.isOver && !gameOverModalOpen && (
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-emerald-600/35 bg-emerald-500/8">
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">
                  {effectiveGameOver.winner === 'w'
                    ? t.play.winnerWhite
                    : effectiveGameOver.winner === 'b'
                      ? t.play.winnerBlack
                      : t.play.draw}{' '}
                  <span className="font-mono text-emerald-700 dark:text-emerald-400">
                    ({effectiveGameOver.result})
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  variant="secondary"
                  size="xs"
                  data-testid="reopen-game-over-modal-btn"
                  onClick={() => setGameOverModalOpen(true)}
                >
                  {t.play.viewSummary}
                </Button>
                <Button
                  variant="primary"
                  size="xs"
                  onClick={handleOpenReview}
                  disabled={moves.length === 0}
                >
                  {t.play.reviewGame}
                </Button>
              </div>
            </div>
          )}

          {isCompactMobile ? (
            <Card className="flex flex-1 min-h-0 flex-col justify-between p-1.5 gap-1.5 overflow-hidden">
              <CompactMoveStrip
                moves={moves}
                activePly={activePlyForList}
                statusText={turnStatusText}
                onSelectPly={(ply) => setInspectPly(ply >= moves.length ? null : ply)}
                onOpenFullList={() => setMovesModalOpen(true)}
                openListLabel={t.play.movesTitle}
              />

              <div
                data-testid="mobile-tablet-play-footer"
                className="shrink-0 flex flex-col gap-1.5"
              >
                {effectiveGameOver.isOver && !gameOverModalOpen ? (
                  <div className="flex items-center gap-1.5">
                    <span className="shrink-0 h-9 px-2 rounded-lg border border-emerald-600/35 bg-emerald-500/8 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center">
                      {effectiveGameOver.result === '1/2-1/2' ? '½-½' : effectiveGameOver.result}
                    </span>
                    <Button
                      variant="secondary"
                      size="xs"
                      data-testid="reopen-game-over-modal-btn"
                      onClick={() => setGameOverModalOpen(true)}
                      className="h-9 flex-1 whitespace-nowrap"
                    >
                      {t.play.viewSummary}
                    </Button>
                    <Button
                      variant="primary"
                      size="xs"
                      data-testid="compact-review-game-btn"
                      onClick={handleOpenReview}
                      disabled={moves.length === 0}
                      className="h-9 flex-1 whitespace-nowrap"
                    >
                      {t.play.reviewGame}
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      data-testid="resign-btn"
                      title={t.play.resign}
                      aria-label={t.play.resign}
                      disabled={effectiveGameOver.isOver || moves.length === 0}
                      onClick={handleResign}
                      className="h-9 rounded-lg flex items-center justify-center bg-surface-subtle hover:bg-surface-inset border border-line-strong text-stone-700 dark:text-stone-200 hover:text-rose-600 dark:hover:text-rose-400 active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Flag className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      data-testid="takeback-btn"
                      title={t.play.takeback}
                      aria-label={t.play.takeback}
                      disabled={!canTakeback}
                      onClick={handleTakeback}
                      className="h-9 rounded-lg flex items-center justify-center bg-surface-subtle hover:bg-surface-inset border border-line-strong text-stone-700 dark:text-stone-200 active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Undo2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      data-testid="hint-btn"
                      title={t.play.hint}
                      aria-label={t.play.hint}
                      disabled={!canRequestHint}
                      onClick={() => void handleRequestHint()}
                      className={`h-9 rounded-lg flex items-center justify-center border active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                        hintArrow
                          ? 'bg-amber-500/12 border-amber-500/45 text-amber-600 dark:text-amber-300'
                          : 'bg-surface-subtle hover:bg-surface-inset border-line-strong text-stone-700 dark:text-stone-200'
                      }`}
                    >
                      <Lightbulb className={`w-4 h-4 ${hintBusy ? 'animate-pulse text-amber-500' : ''}`} />
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-around pt-1 border-t border-line-subtle">
                  <button
                    type="button"
                    onClick={toggleSound}
                    title={soundEnabled ? t.sound.on : t.sound.off}
                    aria-label={soundEnabled ? t.sound.on : t.sound.off}
                    className="h-7 w-9 rounded-md flex items-center justify-center text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-surface-inset transition cursor-pointer"
                  >
                    {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualFlip((f) => !f)}
                    title={t.play.flipBoard}
                    aria-label={t.play.flipBoard}
                    className="h-7 w-9 rounded-md flex items-center justify-center text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-surface-inset transition cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-testid="share-pgn-btn"
                    title={pgnCopied ? t.play.pgnCopied : t.play.sharePgn}
                    aria-label={t.play.sharePgn}
                    disabled={moves.length === 0}
                    onClick={() => void handleExportPgn()}
                    className={`h-7 w-9 rounded-md flex items-center justify-center transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:bg-surface-inset ${
                      pgnCopied
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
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
                    className="h-7 w-9 rounded-md flex items-center justify-center text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-surface-inset disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-testid="open-setup-btn"
                    title={t.play.changeOptions}
                    aria-label={t.play.changeOptions}
                    onClick={returnToSetup}
                    className="h-7 w-9 rounded-md flex items-center justify-center text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-surface-inset transition cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </Card>
          ) : (
            <Card className="flex flex-1 min-h-0 flex-col p-2.5 sm:p-3 gap-2 overflow-hidden">
              <div className="shrink-0 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 truncate">
                    {t.play.movesTitle}
                  </h3>
                  <span className="text-xs text-stone-500 dark:text-stone-400">
                    {turnStatusText}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={toggleSound}
                    title={soundEnabled ? t.sound.on : t.sound.off}
                    className="p-1.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset transition-colors cursor-pointer"
                  >
                    {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualFlip((f) => !f)}
                    title={t.play.flipBoard}
                    className="p-1.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  {isDesktopViewport && (
                    <Button
                      variant="secondary"
                      size="xs"
                      data-testid="open-setup-btn"
                      onClick={returnToSetup}
                      title={t.play.changeOptions}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{t.play.changeOptions}</span>
                    </Button>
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
                <div className="shrink-0 flex flex-wrap gap-1.5 pt-2 border-t border-line-subtle">
                  <Button
                    variant="secondary"
                    size="xs"
                    data-testid="takeback-btn"
                    disabled={!canTakeback}
                    onClick={handleTakeback}
                    title={t.play.takeback}
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="secondary"
                    size="xs"
                    data-testid="hint-btn"
                    disabled={!canRequestHint}
                    onClick={() => void handleRequestHint()}
                    title={t.play.hint}
                    className={
                      hintArrow
                        ? 'border-amber-500/45 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : ''
                    }
                  >
                    <Lightbulb className={`w-3.5 h-3.5 ${hintBusy ? 'animate-pulse' : ''}`} />
                  </Button>
                  <Button
                    variant="secondary"
                    size="xs"
                    data-testid="resign-btn"
                    disabled={effectiveGameOver.isOver || moves.length === 0}
                    onClick={handleResign}
                    className="hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    {t.play.resign}
                  </Button>
                  <Button
                    variant="secondary"
                    size="xs"
                    disabled={moves.length === 0}
                    onClick={() => void handleExportPgn()}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {pgnCopied ? t.play.pgnCopied : t.play.exportPgn}
                  </Button>
                  {moves.length > 0 && !effectiveGameOver.isOver && (
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => void handleOpenReview()}
                      className="flex-1 whitespace-nowrap"
                    >
                      {t.play.reviewGame}
                    </Button>
                  )}
                </div>
              ) : (
                <div
                  data-testid="mobile-tablet-play-footer"
                  className="shrink-0 flex flex-col gap-2 pt-2 border-t border-line-subtle"
                >
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      data-testid="resign-btn"
                      title={t.play.resign}
                      aria-label={t.play.resign}
                      disabled={effectiveGameOver.isOver || moves.length === 0}
                      onClick={handleResign}
                      className="h-10 sm:h-11 rounded-lg flex items-center justify-center bg-surface-subtle hover:bg-surface-inset border border-line-strong text-stone-700 dark:text-stone-200 hover:text-rose-600 dark:hover:text-rose-400 active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Flag className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      data-testid="takeback-btn"
                      title={t.play.takeback}
                      aria-label={t.play.takeback}
                      disabled={!canTakeback}
                      onClick={handleTakeback}
                      className="h-10 sm:h-11 rounded-lg flex items-center justify-center bg-surface-subtle hover:bg-surface-inset border border-line-strong text-stone-700 dark:text-stone-200 active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Undo2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      data-testid="hint-btn"
                      title={t.play.hint}
                      aria-label={t.play.hint}
                      disabled={!canRequestHint}
                      onClick={() => void handleRequestHint()}
                      className={`h-10 sm:h-11 rounded-lg flex items-center justify-center border active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                        hintArrow
                          ? 'bg-amber-500/12 border-amber-500/45 text-amber-600 dark:text-amber-300'
                          : 'bg-surface-subtle hover:bg-surface-inset border-line-strong text-stone-700 dark:text-stone-200'
                      }`}
                    >
                      <Lightbulb className={`w-4 h-4 ${hintBusy ? 'animate-pulse text-amber-500' : ''}`} />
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
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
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
                      className="p-1 rounded text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      data-testid="open-setup-btn"
                      title={t.play.changeOptions}
                      aria-label={t.play.changeOptions}
                      onClick={returnToSetup}
                      className="p-1 rounded text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 transition cursor-pointer"
                    >
                      <Settings className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={movesModalOpen}
        onClose={() => setMovesModalOpen(false)}
        size="sm"
        closeLabel={t.play.closeModal}
        title={
          <span className="inline-flex items-center gap-1.5">
            <ListOrdered className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            {t.play.movesTitle} ({moves.length})
          </span>
        }
      >
        <MoveList
          moves={moves}
          activePly={activePlyForList}
          onSelectPly={(ply) => {
            setInspectPly(ply >= moves.length ? null : ply);
            setMovesModalOpen(false);
          }}
          emptyText={t.play.noMovesYet}
        />
      </Modal>

      {effectiveGameOver.isOver && (
        <GameOverModal
          open={gameOverModalOpen}
          onClose={() => setGameOverModalOpen(false)}
          gameOver={effectiveGameOver}
          mode={mode}
          humanColor={humanColor}
          reasonLabel={reasonLabel}
          whiteLabel={getPlayerLabel('w')}
          blackLabel={getPlayerLabel('b')}
          movesCount={moves.length}
          postGameReview={postGameReview}
          postGameStatsBusy={postGameStatsBusy}
          postGameStatsProgress={postGameStatsProgress}
          pgnCopied={pgnCopied}
          onOpenReview={() => void handleOpenReview()}
          onPlayAgain={() => startNewGame()}
          onExportPgn={() => void handleExportPgn()}
        />
      )}
    </div>
  );
}
