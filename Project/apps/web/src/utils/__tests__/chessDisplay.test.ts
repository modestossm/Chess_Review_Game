import { describe, expect, it, vi } from 'vitest';
import type { MoveRecord } from '@chess/chess-core';
import {
  readJsonStorage,
  readStorage,
  removeStorage,
  writeJsonStorage,
  writeStorage,
} from '../../services/clientStorage';
import {
  formatAiError,
  groupMovePairs,
  resolvePlayerDisplayName,
  uciToBoardArrow,
} from '../chessDisplay';

function makeMove(ply: number, color: 'w' | 'b', san: string): MoveRecord {
  return {
    ply,
    moveNumber: Math.ceil(ply / 2),
    color,
    san,
    uci: 'e2e4',
    from: 'e2',
    to: 'e4',
    flags: 'b',
    fenBefore: '8/8/8/8/8/8/8/8 w - - 0 1',
    fenAfter: '8/8/8/8/8/8/8/8 w - - 0 1',
  };
}

describe('chessDisplay utilities', () => {
  it('groups flat move lists into white/black pairs, including black-first starting positions', () => {
    const standard = groupMovePairs([
      makeMove(1, 'w', 'e4'),
      makeMove(2, 'b', 'e5'),
      makeMove(3, 'w', 'Nf3'),
    ]);
    expect(standard).toHaveLength(2);
    expect(standard[0]?.white?.san).toBe('e4');
    expect(standard[0]?.black?.san).toBe('e5');
    expect(standard[1]?.white?.san).toBe('Nf3');
    expect(standard[1]?.black).toBeUndefined();

    const blackFirst = groupMovePairs([makeMove(1, 'b', 'c5'), makeMove(2, 'w', 'Nf3')]);
    expect(blackFirst).toHaveLength(2);
    expect(blackFirst[0]?.white).toBeUndefined();
    expect(blackFirst[0]?.black?.san).toBe('c5');
    expect(blackFirst[1]?.white?.san).toBe('Nf3');
  });

  it('parses UCI arrows safely and formats display names & AI errors', () => {
    expect(uciToBoardArrow('e2e4', '#16a34a')).toEqual({
      from: 'e2',
      to: 'e4',
      color: '#16a34a',
    });
    expect(uciToBoardArrow('invalid', '#16a34a')).toBeNull();
    expect(uciToBoardArrow(null, '#16a34a')).toBeNull();

    expect(resolvePlayerDisplayName('  Sam ', 'Account', 'You')).toBe('Sam');
    expect(resolvePlayerDisplayName('   ', 'Account', 'You')).toBe('Account');
    expect(resolvePlayerDisplayName('', null, 'You')).toBe('You');

    expect(formatAiError(new Error('timeout'), 'Failed')).toBe('Failed (timeout)');
    expect(formatAiError('unknown', 'Failed')).toBe('Failed');
  });

  it('reads/writes clientStorage safely without throwing on quota or malformed JSON', () => {
    const map = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => map.set(k, v),
        removeItem: (k: string) => map.delete(k),
      },
      sessionStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('quota');
        },
        removeItem: () => {
          throw new Error('blocked');
        },
      },
    });

    expect(writeStorage('k1', 'v1')).toBe(true);
    expect(readStorage('k1')).toBe('v1');
    removeStorage('k1');
    expect(readStorage('k1')).toBeNull();

    expect(writeJsonStorage('obj', { ok: true })).toBe(true);
    expect(readJsonStorage<{ ok: boolean }>('obj')).toEqual({ ok: true });

    map.set('broken', '{not-json');
    expect(readJsonStorage('broken')).toBeNull();

    // Session storage errors are swallowed cleanly
    expect(writeStorage('s', '1', 'session')).toBe(false);
    expect(readStorage('s', 'session')).toBeNull();
    expect(() => removeStorage('s', 'session')).not.toThrow();

    vi.unstubAllGlobals();
  });
});
