import type { BotProfile, EngineLine, NormalizedScore, SideToMove } from './types.js';

/**
 * Explicit Elo-selectable bot presets.
 * Stockfish's native UCI_Elo typically bottoms out around ~1320 Elo, so profiles <= 1200
 * use shallow depth + weighted MultiPV sampling to emulate realistic beginner/casual play.
 */
export const BOT_PROFILES: BotProfile[] = [
  {
    id: 'bot-100',
    elo: 100,
    tierKey: 'beginner',
    strategy: 'multipv-sample',
    depth: 1,
    movetimeMs: 100,
    multiPv: 8,
    temperatureCp: 900,
  },
  {
    id: 'bot-200',
    elo: 200,
    tierKey: 'beginner',
    strategy: 'multipv-sample',
    depth: 1,
    movetimeMs: 110,
    multiPv: 7,
    temperatureCp: 620,
  },
  {
    id: 'bot-400',
    elo: 400,
    tierKey: 'beginner',
    strategy: 'multipv-sample',
    depth: 1,
    movetimeMs: 120,
    multiPv: 5,
    temperatureCp: 380,
  },
  {
    id: 'bot-600',
    elo: 600,
    tierKey: 'beginner',
    strategy: 'multipv-sample',
    depth: 2,
    movetimeMs: 140,
    multiPv: 5,
    temperatureCp: 260,
  },
  {
    id: 'bot-800',
    elo: 800,
    tierKey: 'beginner',
    strategy: 'multipv-sample',
    depth: 3,
    movetimeMs: 160,
    multiPv: 4,
    temperatureCp: 170,
  },
  {
    id: 'bot-1000',
    elo: 1000,
    tierKey: 'casual',
    strategy: 'multipv-sample',
    depth: 4,
    movetimeMs: 200,
    multiPv: 4,
    temperatureCp: 110,
  },
  {
    id: 'bot-1200',
    elo: 1200,
    tierKey: 'casual',
    strategy: 'multipv-sample',
    depth: 5,
    movetimeMs: 240,
    multiPv: 3,
    temperatureCp: 65,
  },
  {
    id: 'bot-1400',
    elo: 1400,
    tierKey: 'club',
    strategy: 'uci-elo',
    depth: 8,
    movetimeMs: 300,
    multiPv: 1,
  },
  {
    id: 'bot-1600',
    elo: 1600,
    tierKey: 'club',
    strategy: 'uci-elo',
    depth: 10,
    movetimeMs: 350,
    multiPv: 1,
  },
  {
    id: 'bot-1800',
    elo: 1800,
    tierKey: 'advanced',
    strategy: 'uci-elo',
    depth: 11,
    movetimeMs: 420,
    multiPv: 1,
  },
  {
    id: 'bot-2000',
    elo: 2000,
    tierKey: 'advanced',
    strategy: 'uci-elo',
    depth: 12,
    movetimeMs: 500,
    multiPv: 1,
  },
  {
    id: 'bot-2200',
    elo: 2200,
    tierKey: 'master',
    strategy: 'uci-elo',
    depth: 13,
    movetimeMs: 550,
    multiPv: 1,
  },
  {
    id: 'bot-2400',
    elo: 2400,
    tierKey: 'grandmaster',
    strategy: 'full',
    depth: 14,
    movetimeMs: 650,
    multiPv: 1,
  },
  {
    id: 'bot-2800',
    elo: 2800,
    tierKey: 'grandmaster',
    strategy: 'full',
    depth: 16,
    movetimeMs: 900,
    multiPv: 1,
  },
];

export function getBotProfileById(id: string): BotProfile {
  return (
    BOT_PROFILES.find((p) => p.id === id) ??
    BOT_PROFILES.find((p) => p.id === 'bot-800') ??
    BOT_PROFILES[0]!
  );
}

function scoreToMoverCentipawns(score: NormalizedScore, sideToMove: SideToMove): number {
  const sign = sideToMove === 'b' ? -1 : 1;
  if (score.type === 'mate') {
    const mateVal = score.value * sign;
    return mateVal > 0 ? 10000 - Math.abs(mateVal) * 10 : -10000 + Math.abs(mateVal) * 10;
  }
  return score.value * sign;
}

/**
 * Selects a move from MultiPV candidate lines using temperature-weighted sampling
 * so lower-Elo bots make realistic inaccuracies/blunders while preferring stronger moves as Elo rises.
 */
export function selectBotMoveFromLines(
  lines: EngineLine[],
  sideToMove: SideToMove,
  profile: BotProfile,
  rng: () => number = Math.random,
): string | null {
  if (lines.length === 0) {
    return null;
  }

  const sorted = [...lines].sort((a, b) => {
    const aCp = scoreToMoverCentipawns(a.score, sideToMove);
    const bCp = scoreToMoverCentipawns(b.score, sideToMove);
    return bCp - aCp;
  });

  if (profile.strategy !== 'multipv-sample' || sorted.length === 1) {
    return sorted[0]?.bestMove ?? null;
  }

  const bestCp = scoreToMoverCentipawns(sorted[0]!.score, sideToMove);
  const temp = Math.max(25, profile.temperatureCp ?? 120);

  // If there is a forced mate-in-1/2 on the board and Elo >= 800, usually spot it.
  if (bestCp >= 9900 && profile.elo >= 800 && rng() < 0.85) {
    return sorted[0]!.bestMove;
  }

  const weights = sorted.map((line) => {
    const cp = scoreToMoverCentipawns(line.score, sideToMove);
    const loss = Math.max(0, bestCp - cp);
    return Math.exp(-loss / temp);
  });

  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  if (totalWeight <= 0) {
    return sorted[0]?.bestMove ?? null;
  }

  let pick = rng() * totalWeight;
  for (let i = 0; i < sorted.length; i += 1) {
    pick -= weights[i] ?? 0;
    if (pick <= 0) {
      return sorted[i]!.bestMove;
    }
  }

  return sorted[sorted.length - 1]?.bestMove ?? sorted[0]?.bestMove ?? null;
}
