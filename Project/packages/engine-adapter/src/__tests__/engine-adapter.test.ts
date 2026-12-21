import { describe, expect, it } from 'vitest';
import { BOT_PROFILES, getBotProfileById, selectBotMoveFromLines } from '../botProfiles.js';
import type { EngineLine, UciTransport } from '../types.js';
import {
  EngineAbortedError,
  EngineCrashError,
  EngineTimeoutError,
  UciEngine,
} from '../uciEngine.js';
import { parseBestMoveLine, parseUciInfoLine } from '../uciParser.js';

class MockUciTransport implements UciTransport {
  public sent: string[] = [];
  private listeners = new Set<(line: string) => void>();
  private errorListeners = new Set<(err: Error) => void>();
  public onCommand?: (cmd: string, emit: (line: string) => void) => void;

  public send(command: string): void {
    this.sent.push(command);
    this.onCommand?.(command, (line) => this.emit(line));
  }

  public emit(line: string): void {
    for (const listener of this.listeners) {
      listener(line);
    }
  }

  public emitError(err: Error): void {
    for (const listener of this.errorListeners) {
      listener(err);
    }
  }

  public onMessage(listener: (line: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onError(listener: (err: Error) => void): () => void {
    this.errorListeners.add(listener);
    return () => {
      this.errorListeners.delete(listener);
    };
  }

  public terminate(): void {
    this.listeners.clear();
    this.errorListeners.clear();
  }
}

describe('uciParser', () => {
  it('normalizes cp and mate scores to White perspective', () => {
    const whiteInfo = parseUciInfoLine(
      'info depth 12 multipv 1 score cp 45 pv e2e4 e7e5 g1f3',
      'w',
    );
    expect(whiteInfo?.score).toEqual({ type: 'cp', value: 45 });
    expect(whiteInfo?.bestMove).toBe('e2e4');

    const blackInfo = parseUciInfoLine(
      'info depth 12 multipv 2 score cp 120 pv e7e5 g1f3',
      'b',
    );
    expect(blackInfo?.score).toEqual({ type: 'cp', value: -120 });
    expect(blackInfo?.multipv).toBe(2);

    const blackMate = parseUciInfoLine('info depth 14 score mate 2 pv d8h4 g2g3 h4e4', 'b');
    expect(blackMate?.score).toEqual({ type: 'mate', value: -2 });
  });

  it('parses bestmove lines', () => {
    expect(parseBestMoveLine('bestmove e2e4 ponder e7e5')).toBe('e2e4');
    expect(parseBestMoveLine('bestmove (none)')).toBeNull();
  });
});

describe('botProfiles and sampling', () => {
  it('samples suboptimal moves for low Elo bots and picks top move for higher Elo', () => {
    const lines: EngineLine[] = [
      { multipv: 1, depth: 2, score: { type: 'cp', value: 100 }, pv: ['e2e4'], bestMove: 'e2e4' },
      { multipv: 2, depth: 2, score: { type: 'cp', value: -200 }, pv: ['a2a3'], bestMove: 'a2a3' },
    ];
    const bot400 = getBotProfileById('bot-400');
    // rng returning 0.99 picks the second line when temperature is high
    expect(selectBotMoveFromLines(lines, 'w', bot400, () => 0.99)).toBe('a2a3');

    const bot1600 = getBotProfileById('bot-1600');
    expect(selectBotMoveFromLines(lines, 'w', bot1600, () => 0.99)).toBe('e2e4');

    expect(getBotProfileById('bot-100').elo).toBe(100);
    expect(getBotProfileById('bot-200').elo).toBe(200);
    expect(getBotProfileById('bot-2800')).toMatchObject({ elo: 2800, strategy: 'full' });
    expect(getBotProfileById('unknown-bot').id).toBe('bot-800');
  });

  it('calibrates low-Elo profiles (100-1200) monotonically', () => {
    const lowElo = BOT_PROFILES.filter((p) => p.elo <= 1200);
    expect(lowElo.map((p) => p.elo)).toEqual([100, 200, 400, 600, 800, 1000, 1200]);

    for (let i = 1; i < lowElo.length; i += 1) {
      const prev = lowElo[i - 1]!;
      const curr = lowElo[i]!;
      expect(curr.multiPv).toBeLessThan(prev.multiPv);
      expect(curr.temperatureCp!).toBeLessThan(prev.temperatureCp!);
      expect(curr.blunderChance!).toBeLessThan(prev.blunderChance!);
      expect(curr.mateSpotChance!).toBeGreaterThan(prev.mateSpotChance!);
    }
  });

  it('produces realistic blunders, mistakes, and decreasing cp loss as Elo rises', () => {
    const candidates: EngineLine[] = [
      { multipv: 1, depth: 2, score: { type: 'cp', value: 120 }, pv: ['e2e4'], bestMove: 'e2e4' },
      { multipv: 2, depth: 2, score: { type: 'cp', value: 105 }, pv: ['d2d4'], bestMove: 'd2d4' },
      { multipv: 3, depth: 2, score: { type: 'cp', value: 70 }, pv: ['g1f3'], bestMove: 'g1f3' },
      { multipv: 4, depth: 2, score: { type: 'cp', value: 10 }, pv: ['c2c4'], bestMove: 'c2c4' }, // loss 110 (mistake)
      { multipv: 5, depth: 2, score: { type: 'cp', value: -50 }, pv: ['b1c3'], bestMove: 'b1c3' }, // loss 170 (mistake)
      { multipv: 6, depth: 2, score: { type: 'cp', value: -230 }, pv: ['g2g4'], bestMove: 'g2g4' }, // loss 350 (blunder)
      { multipv: 7, depth: 2, score: { type: 'cp', value: -380 }, pv: ['h2h4'], bestMove: 'h2h4' }, // loss 500 (blunder)
      { multipv: 8, depth: 2, score: { type: 'mate', value: -1 }, pv: ['f2f3'], bestMove: 'f2f3' }, // self-mate
    ];

    const bot800 = getBotProfileById('bot-800');
    // Blunder roll (0.01 < blunderChance 0.035) picks a realistic blunder while avoiding self-mate and >420cp hangs
    const blunderPick = selectBotMoveFromLines(candidates, 'w', bot800, () => 0.01);
    expect(blunderPick).toBe('g2g4');

    // Mistake roll (0.06 in [0.035, 0.135)) picks from the 60-220 cp mistake band
    const mistakePick = selectBotMoveFromLines(candidates, 'w', bot800, () => 0.06);
    expect(['c2c4', 'b1c3']).toContain(mistakePick);

    // Normal roll (0.50 >= 0.135) plays a solid move and does not hang >120cp
    const normalPick = selectBotMoveFromLines(candidates, 'w', bot800, () => 0.5);
    expect(['e2e4', 'd2d4', 'g1f3', 'c2c4']).toContain(normalPick);

    // Deterministic seeded LCG Monte Carlo comparison across Elo presets
    const cpLossByMove = new Map<string, number>([
      ['e2e4', 0],
      ['d2d4', 15],
      ['g1f3', 50],
      ['c2c4', 110],
      ['b1c3', 170],
      ['g2g4', 350],
      ['h2h4', 500],
      ['f2f3', 2000],
    ]);

    const avgLossFor = (botId: string) => {
      const profile = getBotProfileById(botId);
      let seed = 1337;
      const seededRng = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      let totalLoss = 0;
      const samples = 400;
      for (let i = 0; i < samples; i += 1) {
        const chosen = selectBotMoveFromLines(candidates, 'w', profile, seededRng);
        totalLoss += cpLossByMove.get(chosen ?? 'e2e4') ?? 0;
      }
      return totalLoss / samples;
    };

    const loss100 = avgLossFor('bot-100');
    const loss400 = avgLossFor('bot-400');
    const loss800 = avgLossFor('bot-800');
    const loss1200 = avgLossFor('bot-1200');
    const loss1600 = avgLossFor('bot-1600');

    expect(loss100).toBeGreaterThan(loss400);
    expect(loss400).toBeGreaterThan(loss800);
    expect(loss800).toBeGreaterThan(loss1200);
    expect(loss1200).toBeGreaterThan(loss1600);
    expect(loss1600).toBe(0);
  });

  it('respects Elo mateSpotChance on forced mate positions', () => {
    const mateLines: EngineLine[] = [
      { multipv: 1, depth: 2, score: { type: 'mate', value: 1 }, pv: ['d8h4'], bestMove: 'd8h4' },
      { multipv: 2, depth: 2, score: { type: 'cp', value: 50 }, pv: ['e7e5'], bestMove: 'e7e5' },
      { multipv: 3, depth: 2, score: { type: 'cp', value: -260 }, pv: ['a7a6'], bestMove: 'a7a6' },
    ];

    const bot100 = getBotProfileById('bot-100');
    // rng returns 0.35 (> mateSpotChance 0.20) -> misses mate and picks a non-mate move
    const bot100Pick = selectBotMoveFromLines(mateLines, 'w', bot100, () => 0.35);
    expect(bot100Pick).not.toBe('d8h4');
    expect(['e7e5', 'a7a6']).toContain(bot100Pick);

    const bot1200 = getBotProfileById('bot-1200');
    // rng returns 0.35 (< mateSpotChance 0.90) -> spots forced mate
    expect(selectBotMoveFromLines(mateLines, 'w', bot1200, () => 0.35)).toBe('d8h4');
  });
});

describe('UciEngine', () => {
  it('performs handshake, configures MultiPV, and supports cancellation', async () => {
    const transport = new MockUciTransport();
    transport.onCommand = (cmd, emit) => {
      if (cmd === 'uci') {
        queueMicrotask(() => emit('uciok'));
      } else if (cmd === 'isready') {
        queueMicrotask(() => emit('readyok'));
      } else if (cmd.startsWith('go ')) {
        queueMicrotask(() => {
          emit('info depth 10 multipv 1 score cp 35 pv e2e4 e7e5');
          emit('info depth 10 multipv 2 score cp 20 pv d2d4 d7d5');
          emit('bestmove e2e4');
        });
      }
    };

    const engine = new UciEngine(transport);
    const analysis = await engine.analyzePosition(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      { depth: 10, multiPv: 2 },
    );

    expect(analysis.bestMove).toBe('e2e4');
    expect(analysis.lines).toHaveLength(2);
    expect(transport.sent).toContain('setoption name MultiPV value 2');

    // Verify abort flow
    const slowTransport = new MockUciTransport();
    slowTransport.onCommand = (cmd, emit) => {
      if (cmd === 'uci') queueMicrotask(() => emit('uciok'));
      if (cmd === 'isready') queueMicrotask(() => emit('readyok'));
    };
    const slowEngine = new UciEngine(slowTransport);
    const controller = new AbortController();
    const pending = slowEngine.analyzePosition(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      { signal: controller.signal },
    );
    setTimeout(() => controller.abort(), 5);
    await expect(pending).rejects.toThrowError(EngineAbortedError);
  });

  it('configures Hash option and rejects immediately on worker crash', async () => {
    const transport = new MockUciTransport();
    transport.onCommand = (cmd, emit) => {
      if (cmd === 'uci') queueMicrotask(() => emit('uciok'));
      if (cmd === 'isready') queueMicrotask(() => emit('readyok'));
    };

    const engine = new UciEngine(transport, { hashMb: 8 });
    await engine.init();
    expect(transport.sent).toContain('setoption name Hash value 8');

    const pending = engine.analyzePosition(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      { depth: 10 },
    );
    queueMicrotask(() => transport.emitError(new Error('WASM OOM')));
    await expect(pending).rejects.toThrowError(EngineCrashError);
  });

  it('times out hung init and flushes or times out hung go commands', async () => {
    const hungInitTransport = new MockUciTransport();
    const hungInitEngine = new UciEngine(hungInitTransport, { initTimeoutMs: 30 });
    await expect(hungInitEngine.init()).rejects.toThrowError(EngineTimeoutError);

    // Search that responds to stop during grace period still resolves cleanly
    const stopGraceTransport = new MockUciTransport();
    stopGraceTransport.onCommand = (cmd, emit) => {
      if (cmd === 'uci') queueMicrotask(() => emit('uciok'));
      if (cmd === 'isready') queueMicrotask(() => emit('readyok'));
      if (cmd === 'stop') queueMicrotask(() => emit('bestmove g1f3'));
    };
    const graceEngine = new UciEngine(stopGraceTransport, { commandTimeoutMs: 30 });
    const graceResult = await graceEngine.analyzePosition(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      { depth: 10, timeoutMs: 30 },
    );
    expect(graceResult.bestMove).toBe('g1f3');
    expect(stopGraceTransport.sent).toContain('stop');

    // Search where worker ignores even stop rejects with EngineTimeoutError
    const frozenTransport = new MockUciTransport();
    frozenTransport.onCommand = (cmd, emit) => {
      if (cmd === 'uci') queueMicrotask(() => emit('uciok'));
      if (cmd === 'isready') queueMicrotask(() => emit('readyok'));
    };
    const frozenEngine = new UciEngine(frozenTransport, { commandTimeoutMs: 25 });
    await expect(
      frozenEngine.analyzePosition(
        'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        { depth: 10, timeoutMs: 25 },
      ),
    ).rejects.toThrowError(EngineTimeoutError);
  });

  it('drains stale output with isready after an aborted search', async () => {
    const transport = new MockUciTransport();
    let goCount = 0;
    transport.onCommand = (cmd, emit) => {
      if (cmd === 'uci') queueMicrotask(() => emit('uciok'));
      if (cmd === 'isready') queueMicrotask(() => emit('readyok'));
      if (cmd === 'stop') {
        // Delayed bestmove from aborted search
        setTimeout(() => emit('bestmove a2a3'), 10);
      }
      if (cmd.startsWith('go ')) {
        goCount += 1;
        if (goCount === 2) {
          queueMicrotask(() => emit('bestmove d2d4'));
        }
      }
    };

    const engine = new UciEngine(transport);
    const controller = new AbortController();
    const first = engine.analyzePosition(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      { signal: controller.signal },
    );
    setTimeout(() => controller.abort(), 5);
    await expect(first).rejects.toThrowError(EngineAbortedError);

    const second = await engine.analyzePosition(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    );
    expect(second.bestMove).toBe('d2d4');
    expect(transport.sent.filter((cmd) => cmd === 'isready').length).toBeGreaterThanOrEqual(2);
  });
});
