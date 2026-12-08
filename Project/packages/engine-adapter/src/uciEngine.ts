import { selectBotMoveFromLines } from './botProfiles.js';
import type {
  AnalyzeOptions,
  BotProfile,
  EngineLine,
  PositionAnalysis,
  UciTransport,
} from './types.js';
import { getSideToMoveFromFen, parseBestMoveLine, parseUciInfoLine } from './uciParser.js';

export class EngineAbortedError extends Error {
  constructor(message = 'Engine command aborted') {
    super(message);
    this.name = 'EngineAbortedError';
  }
}

/**
 * Serialized UCI client managing handshake, position analysis, MultiPV, cancellation, and bot play.
 */
export class UciEngine {
  private readonly transport: UciTransport;
  private initialized = false;
  private terminated = false;
  private queue: Promise<unknown> = Promise.resolve();
  private lastLimitStrength: boolean | null = null;
  private lastUciElo: number | null = null;
  private lastMultiPv: number | null = null;

  constructor(transport: UciTransport) {
    this.transport = transport;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private waitForLine(predicate: (line: string) => boolean, signal?: AbortSignal): Promise<string> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new EngineAbortedError());
        return;
      }

      let unsubscribe = () => {};
      const onAbort = () => {
        unsubscribe();
        reject(new EngineAbortedError());
      };

      unsubscribe = this.transport.onMessage((line) => {
        if (predicate(line)) {
          signal?.removeEventListener('abort', onAbort);
          unsubscribe();
          resolve(line);
        }
      });

      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  /**
   * Completes the `uci` and `isready` handshake once.
   */
  public init(): Promise<void> {
    return this.enqueue(async () => {
      if (this.terminated) {
        throw new Error('Engine already terminated');
      }
      if (this.initialized) {
        return;
      }
      const uciOk = this.waitForLine((line) => line.trim() === 'uciok');
      this.transport.send('uci');
      await uciOk;

      const readyOk = this.waitForLine((line) => line.trim() === 'readyok');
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
      signal?: AbortSignal;
    },
  ): Promise<PositionAnalysis> {
    return this.enqueue(async () => {
      if (this.terminated) {
        throw new Error('Engine already terminated');
      }
      if (options.signal?.aborted) {
        throw new EngineAbortedError();
      }
      if (!this.initialized) {
        throw new Error('Call init() before analyzing positions');
      }

      const sideToMove = getSideToMoveFromFen(fen);
      this.configureOptions(options.limitStrength, options.uciElo, options.multiPv);

      const lineByPv = new Map<number, EngineLine>();
      let highestDepth = 0;
      let bestMove: string | null = null;

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        let unsubscribe = () => {};

        const cleanup = () => {
          unsubscribe();
          options.signal?.removeEventListener('abort', onAbort);
        };

        const onAbort = () => {
          if (settled) {
            return;
          }
          settled = true;
          this.transport.send('stop');
          cleanup();
          reject(new EngineAbortedError());
        };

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
    await this.init();
    return this.runGo(fen, {
      depth: options.depth ?? 12,
      movetimeMs: options.movetimeMs,
      multiPv: Math.max(1, options.multiPv ?? 1),
      limitStrength: false,
      uciElo: null,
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
  ): Promise<string | null> {
    await this.init();
    const analysis = await this.runGo(fen, {
      depth: profile.depth,
      movetimeMs: profile.movetimeMs,
      multiPv: profile.multiPv,
      limitStrength: profile.strategy === 'uci-elo',
      uciElo: profile.strategy === 'uci-elo' ? profile.elo : null,
      signal,
    });

    if (profile.strategy === 'multipv-sample' && analysis.lines.length > 0) {
      return selectBotMoveFromLines(analysis.lines, getSideToMoveFromFen(fen), profile, rng);
    }
    return analysis.bestMove;
  }

  public terminate(): void {
    this.terminated = true;
    this.transport.terminate();
  }
}
