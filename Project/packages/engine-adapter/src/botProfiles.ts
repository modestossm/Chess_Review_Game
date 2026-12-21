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
    movetimeMs: 150,
    multiPv: 16,
    temperatureCp: 650,
    mistakeChance: 0.25,
    blunderChance: 0.35,
    mateSpotChance: 0.25,
  },
  {
    id: 'bot-200',
    elo: 200,
    tierKey: 'beginner',
    strategy: 'multipv-sample',
    depth: 1,
    movetimeMs: 150,
    multiPv: 14,
    temperatureCp: 450,
    mistakeChance: 0.24,
    blunderChance: 0.25,
    mateSpotChance: 0.4,
  },
  {
    id: 'bot-400',
    elo: 400,
    tierKey: 'beginner',
    strategy: 'multipv-sample',
    depth: 2,
    movetimeMs: 170,
    multiPv: 11,
    temperatureCp: 350,
    mistakeChance: 0.2,
    blunderChance: 0.14,
    mateSpotChance: 0.58,
  },
  {
    id: 'bot-600',
    elo: 600,
    tierKey: 'beginner',
    strategy: 'multipv-sample',
    depth: 3,
    movetimeMs: 190,
    multiPv: 8,
    temperatureCp: 240,
    mistakeChance: 0.15,
    blunderChance: 0.075,
    mateSpotChance: 0.74,
  },
  {
    id: 'bot-800',
    elo: 800,
    tierKey: 'beginner',
    strategy: 'multipv-sample',
    depth: 4,
    movetimeMs: 220,
    multiPv: 6,
    temperatureCp: 120,
    mistakeChance: 0.12,
    blunderChance: 0.035,
    mateSpotChance: 0.88,
  },
  {
    id: 'bot-1000',
    elo: 1000,
    tierKey: 'casual',
    strategy: 'multipv-sample',
    depth: 5,
    movetimeMs: 240,
    multiPv: 5,
    temperatureCp: 55,
    mistakeChance: 0.085,
    blunderChance: 0.015,
    mateSpotChance: 0.94,
  },
  {
    id: 'bot-1200',
    elo: 1200,
    tierKey: 'casual',
    strategy: 'multipv-sample',
    depth: 6,
    movetimeMs: 260,
    multiPv: 4,
    temperatureCp: 25,
    mistakeChance: 0.05,
    blunderChance: 0.005,
    mateSpotChance: 0.98,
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

interface ScoredCandidate {
  line: EngineLine;
  cp: number;
  loss: number;
}

function pickUniformLine(pool: ScoredCandidate[], rng: () => number): string | null {
  if (pool.length === 0) {
    return null;
  }
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  return pool[idx]?.line.bestMove ?? null;
}

function pickWeightedLine(
  pool: ScoredCandidate[],
  temp: number,
  rng: () => number,
): string | null {
  if (pool.length === 0) {
    return null;
  }
  const bestPoolCp = pool[0]!.cp;
  const weights = pool.map((c) => Math.exp(-Math.max(0, bestPoolCp - c.cp) / temp));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  if (totalWeight <= 0) {
    return pool[0]?.line.bestMove ?? null;
  }

  let pick = rng() * totalWeight;
  for (let i = 0; i < pool.length; i += 1) {
    pick -= weights[i] ?? 0;
    if (pick <= 0) {
      return pool[i]!.line.bestMove;
    }
  }
  return pool[pool.length - 1]?.line.bestMove ?? pool[0]?.line.bestMove ?? null;
}

function withoutSelfMateIfPossible(
  pool: ScoredCandidate[],
  elo: number,
): ScoredCandidate[] {
  if (elo < 600 || pool.length === 0) {
    return pool;
  }
  const safe = pool.filter((c) => c.cp > -9900);
  return safe.length > 0 ? safe : pool;
}

/**
 * Selects a move from MultiPV candidate lines using Elo-calibrated blunder/mistake rolls
 * and temperature-weighted sampling so lower-Elo bots play realistically for their rating.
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

  const sortedByCp = lines
    .map((line) => ({ line, cp: scoreToMoverCentipawns(line.score, sideToMove) }))
    .sort((a, b) => b.cp - a.cp);

  if (profile.strategy !== 'multipv-sample' || sortedByCp.length === 1) {
    return sortedByCp[0]?.line.bestMove ?? null;
  }

  const bestCp = sortedByCp[0]!.cp;
  const candidates: ScoredCandidate[] = sortedByCp.map((item) => ({
    ...item,
    loss: Math.max(0, bestCp - item.cp),
  }));

  const mateSpotChance = profile.mateSpotChance ?? (profile.elo >= 800 ? 0.85 : 0.4);
  if (bestCp >= 9900 && rng() < mateSpotChance) {
    return candidates[0]!.line.bestMove;
  }

  const temp = Math.max(15, profile.temperatureCp ?? 60);
  const blunderChance = profile.blunderChance ?? 0;
  const mistakeChance = profile.mistakeChance ?? 0;
  const maxBlunderLoss =
    profile.elo >= 1200
      ? 260
      : profile.elo >= 1000
        ? 320
        : profile.elo >= 800
          ? 420
          : profile.elo >= 600
            ? 550
            : Number.POSITIVE_INFINITY;
  const maxNormalLoss =
    profile.elo >= 1200
      ? 55
      : profile.elo >= 1000
        ? 80
        : profile.elo >= 800
          ? 120
          : profile.elo >= 600
            ? 180
            : Number.POSITIVE_INFINITY;

  const roll = rng();

  if (roll < blunderChance) {
    const severePool = withoutSelfMateIfPossible(
      candidates.filter((c) => c.loss >= 180 && c.loss <= maxBlunderLoss),
      profile.elo,
    );
    const fallbackSevere =
      severePool.length > 0
        ? severePool
        : withoutSelfMateIfPossible(
            candidates.filter((c) => c.loss >= 180),
            profile.elo,
          );
    const moderatePool =
      fallbackSevere.length > 0
        ? fallbackSevere
        : withoutSelfMateIfPossible(
            candidates.filter((c) => c.loss >= 60),
            profile.elo,
          );
    const blunderPool =
      moderatePool.length > 0
        ? moderatePool
        : candidates.slice(Math.max(1, Math.floor(candidates.length / 2)));
    return profile.elo >= 600
      ? pickWeightedLine(blunderPool, Math.max(80, temp * 1.5), rng)
      : pickUniformLine(blunderPool, rng);
  }

  if (roll < blunderChance + mistakeChance) {
    const primaryMistakes = withoutSelfMateIfPossible(
      candidates.filter((c) => c.loss >= 60 && c.loss <= 220),
      profile.elo,
    );
    if (primaryMistakes.length > 0) {
      return pickWeightedLine(primaryMistakes, Math.max(60, temp), rng);
    }

    const widenedMistakes = withoutSelfMateIfPossible(
      candidates.filter((c) => c.loss >= 35 && c.loss < 320),
      profile.elo,
    );
    if (widenedMistakes.length > 0) {
      return pickWeightedLine(widenedMistakes, Math.max(60, temp), rng);
    }

    const nonBest = candidates.slice(1);
    return pickWeightedLine(nonBest.length > 0 ? nonBest : candidates, temp, rng);
  }

  const normalPool = withoutSelfMateIfPossible(
    candidates.filter((c) => c.loss <= maxNormalLoss),
    profile.elo,
  );
  return pickWeightedLine(normalPool.length > 0 ? normalPool : candidates, temp, rng);
}
