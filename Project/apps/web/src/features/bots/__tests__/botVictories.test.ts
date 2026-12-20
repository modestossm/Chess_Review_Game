import { beforeEach, describe, expect, it } from 'vitest';
import type { StoredGame } from '../../../services/storage';
import {
  countBotVictoriesFromGames,
  countDefeatedCatalogBots,
  mergeBotVictories,
  readStoredBotVictories,
  recordBotVictory,
  resetMemoryBotVictories,
} from '../botVictories';

function makeBotGame(
  id: string,
  botElo: number,
  humanColor: 'w' | 'b',
  winner: 'w' | 'b' | null,
  mode: StoredGame['mode'] = 'bot',
): StoredGame {
  return {
    id,
    createdAt: '2026-12-20T00:00:00.000Z',
    mode,
    whiteName: 'You',
    blackName: `Bot (${botElo} Elo)`,
    humanColor,
    botElo,
    startingFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    finalFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    pgn: '',
    moves: [],
    gameOver: {
      isOver: true,
      result: winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '1/2-1/2',
      reason: winner ? 'checkmate' : 'stalemate',
      winner,
    },
  };
}

describe('botVictories', () => {
  beforeEach(() => {
    resetMemoryBotVictories();
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it('counts only human victories against bots for both colors', () => {
    const games: StoredGame[] = [
      makeBotGame('g1', 100, 'w', 'w'),
      makeBotGame('g2', 100, 'b', 'b'),
      makeBotGame('g3', 100, 'w', 'b'), // bot won
      makeBotGame('g4', 800, 'w', null), // draw
      makeBotGame('g5', 1200, 'b', 'b'),
      makeBotGame('g6', 1200, 'w', 'w', 'pass-and-play'), // non-bot
    ];

    const counts = countBotVictoriesFromGames(games);
    expect(counts).toEqual({ 100: 2, 1200: 1 });
    expect(countDefeatedCatalogBots(counts)).toBe(2);
  });

  it('merges stored and history counts using max without double-counting', () => {
    const merged = mergeBotVictories({ 100: 3, 400: 1 }, { 100: 2, 800: 1 });
    expect(merged).toEqual({ 100: 3, 400: 1, 800: 1 });
    expect(countDefeatedCatalogBots(merged)).toBe(3);
  });

  it('records incremental victories cleanly via recordBotVictory', () => {
    const after1 = recordBotVictory(2800);
    expect(after1[2800]).toBe(1);
    const after2 = recordBotVictory(2800);
    expect(after2[2800]).toBe(2);
    if (typeof window !== 'undefined' && window.localStorage) {
      expect(readStoredBotVictories()[2800]).toBe(2);
    }
  });
});
