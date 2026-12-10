import { INITIAL_FEN, type MoveRecord } from '@chess/chess-core';
import {
  createWebWorkerTransport,
  EngineAbortedError,
  UciEngine,
  type BotProfile,
  type PositionAnalysis,
} from '@chess/engine-adapter';
import {
  buildBasicGameReview,
  getTerminalPositionScore,
  type BasicGameReview,
} from '@chess/review-core';
import { STOCKFISH_WORKER_URL } from '../generated/stockfishAsset';

let sharedEngine: UciEngine | null = null;

function getEngine(): UciEngine {
  if (!sharedEngine) {
    sharedEngine = new UciEngine(createWebWorkerTransport(STOCKFISH_WORKER_URL));
  }
  return sharedEngine;
}

/**
 * Resets the Stockfish worker instance if needed (e.g. after cancellation or crash).
 */
export function resetEngineWorker(): void {
  if (sharedEngine) {
    sharedEngine.terminate();
    sharedEngine = null;
  }
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new EngineAbortedError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new EngineAbortedError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function requestBotMove(
  fen: string,
  profile: BotProfile,
  signal?: AbortSignal,
): Promise<string | null> {
  const engine = getEngine();
  const startedAt = performance.now();
  const move = await engine.chooseBotMove(fen, profile, signal);
  const elapsed = performance.now() - startedAt;
  const minDelayMs =
    profile.elo <= 800
      ? 1200 + Math.floor(Math.random() * 800)
      : profile.elo <= 1600
        ? 1400 + Math.floor(Math.random() * 1000)
        : 1600 + Math.floor(Math.random() * 1000);
  if (elapsed < minDelayMs && !signal?.aborted) {
    await waitWithSignal(minDelayMs - elapsed, signal);
  }
  return move;
}

export async function analyzeSinglePosition(
  fen: string,
  options: { depth?: number; multiPv?: number; signal?: AbortSignal } = {},
): Promise<PositionAnalysis> {
  const terminal = getTerminalPositionScore(fen);
  if (terminal) {
    return {
      fen,
      depth: 0,
      bestMove: null,
      lines: [{ multipv: 1, depth: 0, score: terminal, pv: [], bestMove: '' }],
    };
  }
  const engine = getEngine();
  return engine.analyzePosition(fen, options);
}

/**
 * Depth & MultiPV presets for Stage 2 game review.
 */
export type ReviewDepthPreset = 'fast' | 'standard' | 'deep';

export const REVIEW_DEPTH_PRESETS: Record<
  ReviewDepthPreset,
  { depth: number; multiPv: number }
> = {
  fast: { depth: 8, multiPv: 2 },
  standard: { depth: 12, multiPv: 2 },
  deep: { depth: 16, multiPv: 3 },
};

export function depthToPreset(depth: number): ReviewDepthPreset {
  if (depth >= 15) return 'deep';
  if (depth >= 11) return 'standard';
  return 'fast';
}

/**
 * Runs background position-by-position Stockfish analysis for a game without blocking the UI thread.
 */
export async function runBasicGameReview(
  moves: MoveRecord[],
  startingFen: string = INITIAL_FEN,
  options: {
    depth?: number;
    multiPv?: number;
    whiteElo?: number;
    blackElo?: number;
    onProgress?: (done: number, total: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<BasicGameReview> {
  const depth = options.depth ?? 10;
  const multiPv = options.multiPv ?? 2;
  const fens: string[] = [startingFen, ...moves.map((m) => m.fenAfter)];
  const total = fens.length;
  const analyses: PositionAnalysis[] = [];

  for (let i = 0; i < total; i += 1) {
    if (options.signal?.aborted) {
      throw new DOMException('Review aborted', 'AbortError');
    }
    const fen = fens[i]!;
    const analysis = await analyzeSinglePosition(fen, {
      depth,
      multiPv,
      signal: options.signal,
    });
    analyses.push(analysis);
    options.onProgress?.(i + 1, total);
    // Yield to browser paint loop between positions
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return buildBasicGameReview(moves, analyses, depth, {
    startingFen,
    whiteElo: options.whiteElo,
    blackElo: options.blackElo,
    multiPv,
  });
}
