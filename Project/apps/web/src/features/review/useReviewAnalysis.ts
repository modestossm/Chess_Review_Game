import { useCallback, useEffect, useRef, useState } from 'react';
import type { BasicGameReview } from '@chess/review-core';
import {
  REVIEW_DEPTH_PRESETS,
  depthToPreset,
  resetEngineWorker,
  runBasicGameReview,
  type ReviewDepthPreset,
} from '../../services/engineService';
import { updateGameReview, type StoredGame } from '../../services/storage';
import { fetchRemoteReviewIfNeeded, syncReviewSaved } from '../../services/syncService';

export function useReviewAnalysis(params: {
  game: StoredGame;
  readOnlyShared: boolean;
  isAuthenticated: boolean;
  onGameUpdated: (updated: StoredGame) => void;
  onReviewReplaced?: () => void;
}) {
  const { game, readOnlyShared, isAuthenticated, onGameUpdated, onReviewReplaced } = params;
  const [review, setReview] = useState<BasicGameReview | undefined>(game.review);
  const [depthPreset, setDepthPreset] = useState<ReviewDepthPreset>(() =>
    depthToPreset(game.review?.depth ?? 8),
  );
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: game.moves.length + 1 });
  const abortRef = useRef<AbortController | null>(null);

  const depthConfig = REVIEW_DEPTH_PRESETS[depthPreset];

  const startAnalysis = useCallback(
    async (preset: ReviewDepthPreset) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setAnalyzing(true);
      setProgress({ done: 0, total: game.moves.length + 1 });

      const { depth, multiPv } = REVIEW_DEPTH_PRESETS[preset];
      const whiteElo = game.mode === 'bot' && game.humanColor === 'b' ? game.botElo : undefined;
      const blackElo = game.mode === 'bot' && game.humanColor === 'w' ? game.botElo : undefined;

      try {
        const result = await runBasicGameReview(game.moves, game.startingFen, {
          depth,
          multiPv,
          whiteElo,
          blackElo,
          onProgress: (done, total) => setProgress({ done, total }),
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setReview(result);
        onReviewReplaced?.();
        await updateGameReview(game.id, result);
        if (isAuthenticated && !readOnlyShared) {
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
    [game, isAuthenticated, onGameUpdated, onReviewReplaced, readOnlyShared],
  );

  const cancelAnalysis = useCallback(() => {
    abortRef.current?.abort();
    setAnalyzing(false);
  }, []);

  useEffect(() => {
    setReview(game.review);
    setDepthPreset(depthToPreset(game.review?.depth ?? 8));
  }, [game.id, game.review]);

  useEffect(() => {
    let active = true;
    if (!game.review && game.moves.length > 0 && !readOnlyShared) {
      if (isAuthenticated && game.remoteId) {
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
    };
    // Only auto-start when opening a game without saved review
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id]);

  return {
    review,
    depthPreset,
    setDepthPreset,
    depthConfig,
    analyzing,
    progress,
    startAnalysis,
    cancelAnalysis,
  };
}
