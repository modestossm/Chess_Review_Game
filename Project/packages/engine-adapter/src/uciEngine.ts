import { selectBotMoveFromLines } from './botProfiles.js';
import type {
  AnalyzeOptions,
  BotProfile,
  EngineLine,
  PositionAnalysis,
  UciEngineOptions,
  UciTransport,
} from './types.js';
import { getSideToMoveFromFen, parseBestMoveLine, parseUciInfoLine } from './uciParser.js';

export class EngineAbortedError extends Error {
  constructor(message = 'Engine command aborted') {
    super(message);
    this.name = 'EngineAbortedError';
  }
}

export class EngineTimeoutError extends Error {
  constructor(message = 'Engine timed out waiting for response') {
    super(message);
    this.name = 'EngineTimeoutError';
  }
}

export class EngineCrashError extends Error {
  constructor(message = 'Engine worker encountered a fatal error') {
    super(message);
    this.name = 'EngineCrashError';
  }
}

const DEFAULT_INIT_TIMEOUT_MS = 15_000;
const DEFAULT_COMMAND_TIMEOUT_MS = 15_000;
const STOP_GRACE_TIMEOUT_MS = 700;

/**
 * Serialized UCI client managing handshake, position analysis, MultiPV, cancellation, timeouts, and bot play.
 */
export class UciEngine {
  private readonly transport: UciTransport;
  private readonly hashMb: number | undefined;
  private readonly initTimeoutMs: number;
  private readonly commandTimeoutMs: number;
  private readonly unsubscribeError: () => void;
  private readonly crashWaiters = new Set<(err: EngineCrashError) => void>();

  private initialized = false;
  private terminated = false;
  private needsSync = false;
  private fatalError: EngineCrashError | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private lastLimitStrength: boolean | null = null;
  private lastUciElo: number | null = null;
  private lastMultiPv: number | null = null;

  constructor(transport: UciTransport, options: UciEngineOptions = {}) {
    this.transport = transport;
    this.hashMb = options.hashMb;
    this.initTimeoutMs = options.initTimeoutMs ?? DEFAULT_INIT_TIMEOUT_MS;
    this.commandTimeoutMs = options.commandTimeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS;
    this.unsubscribeError =
      this.transport.onError?.((err) => {
        this.markFatalError(new EngineCrashError(err.message));
      }) ?? (() => {});
  }

  private markFatalError(error: EngineCrashError): void {
    if (this.fatalError) {
      return;
    }
    this.fatalError = error;
    for (const waiter of this.crashWaiters) {
      waiter(error);
    }
    this.crashWaiters.clear();
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private waitForLine(
    predicate: (line: string) => boolean,
    options: { signal?: AbortSignal; timeoutMs?: number; timeoutLabel?: string } = {},
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      if (this.terminated) {
        reject(new EngineCrashError('Engine already terminated'));
        return;
      }
      if (this.fatalError) {
        reject(this.fatalError);
        return;
      }
      if (options.signal?.aborted) {
        reject(new EngineAbortedError());
        return;
      }

      let settled = false;
      let unsubscribe = () => {};
      let timer: ReturnType<typeof setTimeout> | null = null;

      const cleanup = () => {
        unsubscribe();
        options.signal?.removeEventListener('abort', onAbort);
        this.crashWaiters.delete(onCrash);
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new EngineAbortedError());
      };

      const onCrash = (err: EngineCrashError) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      this.crashWaiters.add(onCrash);
      unsubscribe = this.transport.onMessage((line) => {
        if (predicate(line)) {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(line);
        }
      });

      if (options.timeoutMs && options.timeoutMs > 0) {
        timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(
            new EngineTimeoutError(
              options.timeoutLabel
                ? `Engine timed out waiting for ${options.timeoutLabel}`
                : 'Engine timed out waiting for response',
            ),
          );
        }, options.timeoutMs);
      }

      options.signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  /**
   * Completes the `uci` and `isready` handshake once.
   */
  public init(signal?: AbortSignal): Promise<void> {
    return this.enqueue(async () => {
      if (this.terminated) {
        throw new EngineCrashError('Engine already terminated');
      }
      if (this.fatalError) {
        throw this.fatalError;
      }
      if (this.initialized) {
        return;
      }
      const uciOk = this.waitForLine((line) => line.trim() === 'uciok', {
        signal,
        timeoutMs: this.initTimeoutMs,
        timeoutLabel: 'uciok',
      });
      this.transport.send('uci');
      await uciOk;

      if (this.hashMb !== undefined && this.hashMb >= 1) {
        this.transport.send(`setoption name Hash value ${Math.round(this.hashMb)}`);
      }

      const readyOk = this.waitForLine((line) => line.trim() === 'readyok', {
        signal,
        timeoutMs: this.initTimeoutMs,
        timeoutLabel: 'readyok',
      });
      this.transport.send('isready');
      await readyOk;

      this.initialized = true;
    });
  }

  private configureOptions(limitStrength: boolean, uciElo: number | null, multiPv: number): void {
    if (this.lastLimitStrength !== limitStrength) {
      this.transport.send(`setoption name UCI_LimitStrength value ${limitStrength ? 'true' : 'false'}`);
      this.lastLimitStrength = limitStrength;
    }
    if (limitStrength && uciElo !== null && this.lastUciElo !== uciElo) {
      this.transport.send(`setoption name UCI_Elo value ${uciElo}`);
      this.lastUciElo = uciElo;
    }
    if (this.lastMultiPv !== multiPv) {
      this.transport.send(`setoption name MultiPV value ${multiPv}`);
      this.lastMultiPv = multiPv;
    }
  }

  private runGo(
    fen: string,
    options: {
      depth?: number;
      movetimeMs?: number;
      multiPv: number;
      limitStrength: boolean;
      uciElo: number | null;
      timeoutMs?: number;
      signal?: AbortSignal;
    },
  ): Promise<PositionAnalysis> {
    return this.enqueue(async () => {
      if (this.terminated) {
        throw new EngineCrashError('Engine already terminated');
      }
      if (this.fatalError) {
        throw this.fatalError;
      }
      if (options.signal?.aborted) {
        throw new EngineAbortedError();
      }
      if (!this.initialized) {
        throw new Error('Call init() before analyzing positions');
      }

      // Drain any stale bestmove emitted after a previously aborted search
      if (this.needsSync) {
        const readyOk = this.waitForLine((line) => line.trim() === 'readyok', {
          signal: options.signal,
          timeoutMs: Math.min(this.initTimeoutMs, 6_000),
          timeoutLabel: 'readyok',
        });
        this.transport.send('isready');
        await readyOk;
        this.needsSync = false;
      }

      const sideToMove = getSideToMoveFromFen(fen);
      this.configureOptions(options.limitStrength, options.uciElo, options.multiPv);

      const lineByPv = new Map<number, EngineLine>();
      let highestDepth = 0;
      let bestMove: string | null = null;
      const effectiveTimeoutMs =
        options.timeoutMs ?? Math.max(this.commandTimeoutMs, (options.movetimeMs ?? 0) + 10_000);

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        let unsubscribe = () => {};
        let mainTimer: ReturnType<typeof setTimeout> | null = null;
        let graceTimer: ReturnType<typeof setTimeout> | null = null;

        const cleanup = () => {
          unsubscribe();
          options.signal?.removeEventListener('abort', onAbort);
          this.crashWaiters.delete(onCrash);
          if (mainTimer !== null) {
            clearTimeout(mainTimer);
            mainTimer = null;
          }
          if (graceTimer !== null) {
            clearTimeout(graceTimer);
            graceTimer = null;
          }
        };

        const onAbort = () => {
          if (settled) {
            return;
          }
          settled = true;
          this.needsSync = true;
          this.transport.send('stop');
          cleanup();
          reject(new EngineAbortedError());
        };

        const onCrash = (err: EngineCrashError) => {
          if (settled) {
            return;
          }
          settled = true;
          cleanup();
          reject(err);
        };

        this.crashWaiters.add(onCrash);
        unsubscribe = this.transport.onMessage((rawLine) => {
          const parsed = parseUciInfoLine(rawLine, sideToMove);
          if (parsed) {
            const existing = lineByPv.get(parsed.multipv);
            const shouldReplace =
              !existing ||
              parsed.depth > existing.depth ||
              (parsed.depth === existing.depth && existing.isBound && !parsed.isBound);
            if (shouldReplace) {
              lineByPv.set(parsed.multipv, parsed);
            }
            if (parsed.depth > highestDepth) {
              highestDepth = parsed.depth;
            }
            return;
          }

          if (rawLine.trim().startsWith('bestmove ')) {
            bestMove = parseBestMoveLine(rawLine);
            if (!settled) {
              settled = true;
              cleanup();
              resolve();
            }
          }
        });

        if (effectiveTimeoutMs > 0) {
          mainTimer = setTimeout(() => {
            if (settled) return;
            // Ask Stockfish to stop cleanly first and flush its best move so far
            this.transport.send('stop');
            graceTimer = setTimeout(() => {
              if (settled) return;
              settled = true;
              cleanup();
              reject(new EngineTimeoutError('Engine timed out waiting for bestmove'));
            }, STOP_GRACE_TIMEOUT_MS);
          }, effectiveTimeoutMs);
        }

        options.signal?.addEventListener('abort', onAbort, { once: true });
        this.transport.send(`position fen ${fen}`);

        if (options.depth && options.movetimeMs) {
          this.transport.send(`go depth ${options.depth} movetime ${options.movetimeMs}`);
        } else if (options.depth) {
          this.transport.send(`go depth ${options.depth}`);
        } else {
          this.transport.send(`go movetime ${options.movetimeMs ?? 300}`);
        }
      });

      const lines = [...lineByPv.values()].sort((a, b) => a.multipv - b.multipv);
      return {
        fen,
        depth: highestDepth,
        lines,
        bestMove: bestMove ?? lines[0]?.bestMove ?? null,
      };
    });
  }

  /**
   * Analyzes a position with MultiPV (default 1) without Elo limiting.
   */
  public async analyzePosition(fen: string, options: AnalyzeOptions = {}): Promise<PositionAnalysis> {
    await this.init(options.signal);
    return this.runGo(fen, {
      depth: options.depth ?? 12,
      movetimeMs: options.movetimeMs,
      multiPv: Math.max(1, options.multiPv ?? 1),
      limitStrength: false,
      uciElo: null,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
    });
  }

  /**
   * Chooses a bot move according to `BotProfile` (MultiPV sampling <= 1200 Elo, UCI_Elo 1400..2200, full >= 2400).
   */
  public async chooseBotMove(
    fen: string,
    profile: BotProfile,
    signal?: AbortSignal,
    rng: () => number = Math.random,
    timeoutMs?: number,
  ): Promise<string | null> {
    await this.init(signal);
    const analysis = await this.runGo(fen, {
      depth: profile.depth,
      movetimeMs: profile.movetimeMs,
      multiPv: profile.multiPv,
      limitStrength: profile.strategy === 'uci-elo',
      uciElo: profile.strategy === 'uci-elo' ? profile.elo : null,
      timeoutMs,
      signal,
    });

    if (profile.strategy === 'multipv-sample' && analysis.lines.length > 0) {
      return selectBotMoveFromLines(analysis.lines, getSideToMoveFromFen(fen), profile, rng);
    }
    return analysis.bestMove;
  }

  public terminate(): void {
    this.terminated = true;
    this.unsubscribeError();
    const err = new EngineCrashError('Engine terminated');
    for (const waiter of this.crashWaiters) {
      waiter(err);
    }
    this.crashWaiters.clear();
    this.transport.terminate();
  }
}
