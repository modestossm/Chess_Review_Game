import { describe, expect, it } from 'vitest';
import { calculateEloUpdate } from '../modules/ranking/elo.js';

describe('calculateEloUpdate', () => {
  it('awards +16 / -16 for equal 1200 players (<30 games, K=32)', () => {
    const res = calculateEloUpdate({
      whiteElo: 1200,
      blackElo: 1200,
      whiteGamesPlayed: 0,
      blackGamesPlayed: 0,
      result: '1-0',
    });

    expect(res.whiteAfter).toBe(1216);
    expect(res.whiteDelta).toBe(16);
    expect(res.blackAfter).toBe(1184);
    expect(res.blackDelta).toBe(-16);
  });

  it('gives zero delta on a draw between equal players', () => {
    const res = calculateEloUpdate({
      whiteElo: 1400,
      blackElo: 1400,
      whiteGamesPlayed: 10,
      blackGamesPlayed: 10,
      result: '1/2-1/2',
    });

    expect(res.whiteDelta).toBe(0);
    expect(res.blackDelta).toBe(0);
  });

  it('uses K=24 after 30 games and clamps Elo at minimum 100', () => {
    const established = calculateEloUpdate({
      whiteElo: 1200,
      blackElo: 1200,
      whiteGamesPlayed: 50,
      blackGamesPlayed: 50,
      result: '1-0',
    });
    expect(established.whiteDelta).toBe(12);
    expect(established.blackDelta).toBe(-12);

    const clamped = calculateEloUpdate({
      whiteElo: 105,
      blackElo: 105,
      whiteGamesPlayed: 50,
      blackGamesPlayed: 50,
      result: '0-1',
    });
    expect(clamped.whiteAfter).toBe(100);
    expect(clamped.blackAfter).toBe(117);
  });
});
