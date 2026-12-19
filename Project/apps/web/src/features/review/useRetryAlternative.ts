import { useCallback, useEffect, useRef, useState } from 'react';
import { applyMove, type Color, type PieceType, type Square } from '@chess/chess-core';
import type { NormalizedScore } from '@chess/engine-adapter';
import {
  evaluateAlternativeAttempt,
  getTerminalPositionScore,
  type RetryAttemptEvaluation,
  type ReviewedMove,
} from '@chess/review-core';
import type { BoardArrow } from '../../components/ChessBoard';
import { useMoveSound } from '../../hooks/useMoveSound';
import { analyzeSinglePosition, resetEngineWorker } from '../../services/engineService';
import type { StoredGame } from '../../services/storage';

export interface RetryLineItem {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
}

export function useRetryAlternative(params: {
  game: StoredGame;
  analysisDepth: number;
  isGameOver: boolean;
  boardTurn: Color;
  onPrepareEnter: (plyBefore: number) => void;
}) {
  const { game, analysisDepth, isGameOver, boardTurn, onPrepareEnter } = params;
  const playMoveSound = useMoveSound();

  const [retryTarget, setRetryTarget] = useState<ReviewedMove | null>(null);
  const [retryFen, setRetryFen] = useState<string | null>(null);
  const [retryLastMove, setRetryLastMove] = useState<BoardArrow | null>(null);
  const [retryBusy, setRetryBusy] = useState(false);
  const [retryBotThinking, setRetryBotThinking] = useState(false);
  const [retryEval, setRetryEval] = useState<RetryAttemptEvaluation | null>(null);
  const [retryPlayedSan, setRetryPlayedSan] = useState<string | null>(null);
  const [retryLine, setRetryLine] = useState<RetryLineItem[]>([]);
  const [retryCurrentScore, setRetryCurrentScore] = useState<NormalizedScore | null>(null);

  const retryAbortRef = useRef<AbortController | null>(null);

  const retryUserColor: Color | null = retryTarget
    ? game.mode === 'bot' && game.humanColor
      ? game.humanColor
      : retryTarget.color
    : null;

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

  useEffect(() => {
    clearRetryState();
    return () => {
      retryAbortRef.current?.abort();
    };
  }, [clearRetryState, game.id, game.moves.length, game.review]);

  const triggerBotReply = useCallback(
    async (
      fenBeforeBot: string,
      botPly: number,
      controller: AbortController,
      precomputedAnalysis?: Awaited<ReturnType<typeof analyzeSinglePosition>>,
    ) => {
      try {
        const analysis =
          precomputedAnalysis ??
          (await analyzeSinglePosition(fenBeforeBot, {
            depth: Math.min(analysisDepth, 10),
            multiPv: 1,
            signal: controller.signal,
          }));
        if (controller.signal.aborted) return;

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
          if (controller.signal.aborted) return;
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
            playMoveSound(botApplied.move, botApplied.gameOver.isOver);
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
    },
    [analysisDepth, playMoveSound],
  );

  const enterRetryMode = useCallback(
    (targetMove: ReviewedMove) => {
      retryAbortRef.current?.abort();
      retryAbortRef.current = null;
      onPrepareEnter(targetMove.ply - 1);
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
    },
    [game.humanColor, game.mode, onPrepareEnter, triggerBotReply],
  );

  const handleRetryMove = useCallback(
    (move: { from: Square; to: Square; promotion?: PieceType }) => {
      if (
        !retryTarget ||
        retryBusy ||
        isGameOver ||
        (retryUserColor && boardTurn !== retryUserColor)
      ) {
        return false;
      }
      const baseFen = retryFen ?? retryTarget.fenBefore;
      const nextPly = retryTarget.ply + retryLine.length;
      const applied = applyMove(baseFen, move, nextPly);
      if (!applied) return false;

      const isFirstUserMove = retryLine.length === 0 && retryTarget.color === retryUserColor;
      playMoveSound(applied.move, applied.gameOver.isOver);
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
            depth: Math.min(analysisDepth, 10),
            multiPv: 1,
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          const scoreAfter = analysis.lines[0]?.score ?? { type: 'cp' as const, value: 0 };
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
    },
    [
      analysisDepth,
      boardTurn,
      isGameOver,
      playMoveSound,
      retryBusy,
      retryFen,
      retryLine.length,
      retryTarget,
      retryUserColor,
      triggerBotReply,
    ],
  );

  return {
    retryTarget,
    retryFen,
    retryLastMove,
    retryBusy,
    retryBotThinking,
    retryEval,
    retryPlayedSan,
    retryLine,
    retryCurrentScore,
    retryUserColor,
    clearRetryState,
    enterRetryMode,
    handleRetryMove,
  };
}
