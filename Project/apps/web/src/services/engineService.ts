import { INITIAL_FEN, type MoveRecord } from '@chess/chess-core';
import {
  createWebWorkerTransport,
  EngineAbortedError,
  EngineCrashError,
  EngineTimeoutError,
  UciEngine,
  type BotProfile,
  type PositionAnalysis,
} from '@chess/engine-adapter';
import {
  buildBasicGameReview,
  getTerminalPositionScore,
  type BasicGameReview,
} from '@chess/review-core';
import { STOCKFISH_ASM_WORKER_URL, STOCKFISH_WORKER_URL } from '../generated/stockfishAsset';

export type EngineBackend = 'wasm' | 'asm';

interface DeviceCapabilitySnapshot {
  deviceMemory?: number;
  hardwareConcurrency?: number;
  userAgent?: string;
  hasWebAssembly?: boolean;
}

function readNavigatorCapabilities(): DeviceCapabilitySnapshot {
  if (typeof navigator === 'undefined') {
    return { hasWebAssembly: typeof WebAssembly !== 'undefined' };
  }
  const navWithMemory = navigator as Navigator & { deviceMemory?: number };
  return {
    deviceMemory: navWithMemory.deviceMemory,
    hardwareConcurrency: navigator.hardwareConcurrency,
    userAgent: navigator.userAgent,
    hasWebAssembly: typeof WebAssembly !== 'undefined',
  };
}

export function isMobileUserAgent(userAgent = ''): boolean {
  return /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(userAgent);
}

/**
 * Heuristic for low-RAM / low-CPU mobile devices where large Hash tables or
 * high MultiPV counts (up to 16) can trigger OOM kills or severe lag.
 */
export function isConstrainedDevice(
  caps: DeviceCapabilitySnapshot = readNavigatorCapabilities(),
): boolean {
  if (caps.hasWebAssembly === false) {
    return true;
  }
  if (typeof caps.deviceMemory === 'number' && caps.deviceMemory <= 3) {
    return true;
  }
  const mobile = isMobileUserAgent(caps.userAgent);
  if (mobile && typeof caps.hardwareConcurrency === 'number' && caps.hardwareConcurrency <= 4) {
    return true;
  }
  return false;
}

/**
 * Scales MultiPV and search depth on weak mobile hardware or ASM.js fallback
 * while keeping Elo behavior intact and avoiding hangs.
 */
export function adaptBotProfileForDevice(
  profile: BotProfile,
  options: { constrained: boolean; backend: EngineBackend },
): BotProfile {
  if (!options.constrained && options.backend === 'wasm') {
    return profile;
  }
  const maxMultiPv = options.backend === 'asm' ? 4 : 6;
  const maxDepth = options.backend === 'asm' ? 10 : 12;
  const maxMovetimeMs = options.backend === 'asm' ? 850 : 900;
  return {
    ...profile,
    multiPv: Math.min(profile.multiPv, maxMultiPv),
    depth: Math.min(profile.depth, maxDepth),
    movetimeMs: Math.min(profile.movetimeMs, maxMovetimeMs),
  };
}

function resolveHashMb(backend: EngineBackend, caps = readNavigatorCapabilities()): number {
  if (backend === 'asm' || isConstrainedDevice(caps)) {
    return 8;
  }
  if (isMobileUserAgent(caps.userAgent)) {
    return 16;
  }
  return 32;
}

let sharedEngine: UciEngine | null = null;
let preferredBackend: EngineBackend =
  typeof WebAssembly === 'undefined' && STOCKFISH_ASM_WORKER_URL ? 'asm' : 'wasm';

export function getActiveEngineBackend(): EngineBackend {
  return preferredBackend;
}

function getWorkerUrlForBackend(backend: EngineBackend): string {
  if (backend === 'asm' && STOCKFISH_ASM_WORKER_URL) {
    return STOCKFISH_ASM_WORKER_URL;
  }
  return STOCKFISH_WORKER_URL;
}

function createEngineForBackend(backend: EngineBackend): UciEngine {
  const hashMb = resolveHashMb(backend);
  const workerUrl = getWorkerUrlForBackend(backend);
  return new UciEngine(createWebWorkerTransport(workerUrl), {
    hashMb,
    initTimeoutMs: backend === 'asm' ? 20_000 : 12_000,
    commandTimeoutMs: backend === 'asm' ? 18_000 : 12_000,
  });
}

function getEngine(): UciEngine {
  if (!sharedEngine) {
    sharedEngine = createEngineForBackend(preferredBackend);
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

function isRecoverableEngineFailure(err: unknown): boolean {
  return err instanceof EngineCrashError || err instanceof EngineTimeoutError;
}

function switchToAsmFallbackIfAvailable(): boolean {
  if (preferredBackend === 'wasm' && STOCKFISH_ASM_WORKER_URL) {
    preferredBackend = 'asm';
    resetEngineWorker();
    return true;
  }
  return false;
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
  const constrained = isConstrainedDevice();
  const startedAt = performance.now();

  const runAttempt = async (backend: EngineBackend, safeFallback = false): Promise<string | null> => {
    const baseProfile = adaptBotProfileForDevice(profile, { constrained, backend });
    const attemptProfile: BotProfile = safeFallback
      ? {
          ...baseProfile,
          depth: Math.min(baseProfile.depth, 4),
          multiPv: Math.min(baseProfile.multiPv, 2),
          movetimeMs: Math.min(baseProfile.movetimeMs, 400),
        }
      : baseProfile;
    const timeoutMs = backend === 'asm' ? 15_000 : Math.max(8_000, attemptProfile.movetimeMs + 6_500);
    const engine = getEngine();
    return engine.chooseBotMove(fen, attemptProfile, signal, Math.random, timeoutMs);
  };

  let move: string | null;
  try {
    move = await runAttempt(preferredBackend, false);
  } catch (err) {
    if (err instanceof EngineAbortedError || signal?.aborted) {
      throw err;
    }
    if (!isRecoverableEngineFailure(err)) {
      throw err;
    }
    // Recover: if WASM crashed/timed out, transparently fall back to ASM.js;
    // otherwise restart the worker and retry with a lightweight search profile.
    const switchedToAsm = switchToAsmFallbackIfAvailable();
    if (!switchedToAsm) {
      resetEngineWorker();
    }
    move = await runAttempt(preferredBackend, !switchedToAsm);
  }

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

  const constrained = isConstrainedDevice();
  const buildOptions = (backend: EngineBackend) => {
    const maxDepth = backend === 'asm' ? 10 : constrained ? 12 : 24;
    return {
      ...options,
      depth: options.depth !== undefined ? Math.min(options.depth, maxDepth) : undefined,
      timeoutMs: backend === 'asm' ? 20_000 : 15_000,
    };
  };

  try {
    return await getEngine().analyzePosition(fen, buildOptions(preferredBackend));
  } catch (err) {
    if (err instanceof EngineAbortedError || options.signal?.aborted) {
      throw err;
    }
    if (!isRecoverableEngineFailure(err)) {
      throw err;
    }
    const switchedToAsm = switchToAsmFallbackIfAvailable();
    if (!switchedToAsm) {
      resetEngineWorker();
    }
    return getEngine().analyzePosition(fen, buildOptions(preferredBackend));
  }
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
