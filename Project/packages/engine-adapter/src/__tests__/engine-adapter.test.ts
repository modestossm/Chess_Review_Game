import { describe, expect, it } from 'vitest';
import { getBotProfileById, selectBotMoveFromLines } from '../botProfiles.js';
import type { EngineLine, UciTransport } from '../types.js';
import { EngineAbortedError, UciEngine } from '../uciEngine.js';
import { parseBestMoveLine, parseUciInfoLine } from '../uciParser.js';

class MockUciTransport implements UciTransport {
  public sent: string[] = [];
  private listeners = new Set<(line: string) => void>();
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

  public onMessage(listener: (line: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public terminate(): void {
    this.listeners.clear();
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
});
