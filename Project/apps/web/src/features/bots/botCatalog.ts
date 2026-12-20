import { BOT_PROFILES, type BotProfile } from '@chess/engine-adapter';

export type BotArchetype =
  | 'baby'
  | 'pod'
  | 'windup'
  | 'rusty'
  | 'helper'
  | 'humanoid'
  | 'steampunk'
  | 'chrome'
  | 'stealth'
  | 'sentinel'
  | 'valkyr'
  | 'sovereign'
  | 'titan'
  | 'nemesis';

export type BotChessPieceKind = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';

export type BotCameraAngle = 'high' | 'level' | 'heroic' | 'low';

export type BotFilterGroup = 'all' | 'beginner' | 'club' | 'advanced' | 'boss';

export interface BotPalette {
  primary: number;
  secondary: number;
  accent: number;
  eye: number;
  rimLight: number;
  keyLight: number;
  particle: number;
  bgHexTop: string;
  bgHexBottom: string;
  pieceColor: number;
  pieceEmissive: number;
  metalness: number;
  roughness: number;
}

export interface BotVisualSpec {
  id: string;
  elo: number;
  code: string;
  avatarUrl: string;
  tierKey: BotProfile['tierKey'];
  archetype: BotArchetype;
  threatLevel: number;
  isBoss: boolean;
  isFinalBoss: boolean;
  pieceKind: BotChessPieceKind;
  cameraAngle: BotCameraAngle;
  particleIntensity: number;
  palette: BotPalette;
  cardBorderClass: string;
  badgeClass: string;
  threatBarClass: string;
  glowHex: string;
}

export const BOT_CATALOG: BotVisualSpec[] = [
  {
    id: 'bot-100',
    elo: 100,
    code: 'BOT-100',
    avatarUrl: '/avatars/bots/bot-100.webp',
    tierKey: 'beginner',
    archetype: 'baby',
    threatLevel: 1,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'pawn',
    cameraAngle: 'high',
    particleIntensity: 0.2,
    palette: {
      primary: 0xdbe7f2,
      secondary: 0x8fb8de,
      accent: 0x60a5fa,
      eye: 0x2563eb,
      rimLight: 0x93c5fd,
      keyLight: 0xfff7ed,
      particle: 0xbae6fd,
      bgHexTop: '#242c35',
      bgHexBottom: '#16191e',
      pieceColor: 0xe6cfa8,
      pieceEmissive: 0x000000,
      metalness: 0.15,
      roughness: 0.45,
    },
    cardBorderClass: 'border-stone-700/80 hover:border-sky-400/50',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
    threatBarClass: 'bg-sky-400',
    glowHex: '#60a5fa',
  },
  {
    id: 'bot-200',
    elo: 200,
    code: 'BOT-200',
    avatarUrl: '/avatars/bots/bot-200.webp',
    tierKey: 'beginner',
    archetype: 'pod',
    threatLevel: 1.6,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'pawn',
    cameraAngle: 'high',
    particleIntensity: 0.25,
    palette: {
      primary: 0xe7eae6,
      secondary: 0x4b5563,
      accent: 0x34d399,
      eye: 0x4ade80,
      rimLight: 0x6ee7b7,
      keyLight: 0xfefce8,
      particle: 0xa7f3d0,
      bgHexTop: '#202b28',
      bgHexBottom: '#141918',
      pieceColor: 0x8b5a3c,
      pieceEmissive: 0x000000,
      metalness: 0.2,
      roughness: 0.35,
    },
    cardBorderClass: 'border-stone-700/80 hover:border-emerald-400/50',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    threatBarClass: 'bg-emerald-400',
    glowHex: '#34d399',
  },
  {
    id: 'bot-400',
    elo: 400,
    code: 'BOT-400',
    avatarUrl: '/avatars/bots/bot-400.webp',
    tierKey: 'beginner',
    archetype: 'windup',
    threatLevel: 2.3,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'pawn',
    cameraAngle: 'high',
    particleIntensity: 0.3,
    palette: {
      primary: 0xd99b26,
      secondary: 0x5c4627,
      accent: 0xfbbf24,
      eye: 0xfef08a,
      rimLight: 0xfcd34d,
      keyLight: 0xffedd5,
      particle: 0xfde68a,
      bgHexTop: '#2c251c',
      bgHexBottom: '#181511',
      pieceColor: 0x7c4a28,
      pieceEmissive: 0x000000,
      metalness: 0.55,
      roughness: 0.42,
    },
    cardBorderClass: 'border-stone-700/80 hover:border-amber-400/50',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    threatBarClass: 'bg-emerald-400',
    glowHex: '#fbbf24',
  },
  {
    id: 'bot-600',
    elo: 600,
    code: 'BOT-600',
    avatarUrl: '/avatars/bots/bot-600.webp',
    tierKey: 'beginner',
    archetype: 'rusty',
    threatLevel: 3,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'knight',
    cameraAngle: 'level',
    particleIntensity: 0.35,
    palette: {
      primary: 0x6e5a49,
      secondary: 0x3c342e,
      accent: 0xb45309,
      eye: 0x38bdf8,
      rimLight: 0xd97706,
      keyLight: 0xfef3c7,
      particle: 0xd6b08c,
      bgHexTop: '#29231e',
      bgHexBottom: '#161412',
      pieceColor: 0xb08a58,
      pieceEmissive: 0x000000,
      metalness: 0.68,
      roughness: 0.65,
    },
    cardBorderClass: 'border-stone-700/80 hover:border-emerald-400/50',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    threatBarClass: 'bg-teal-400',
    glowHex: '#d97706',
  },
  {
    id: 'bot-800',
    elo: 800,
    code: 'BOT-800',
    avatarUrl: '/avatars/bots/bot-800.webp',
    tierKey: 'beginner',
    archetype: 'helper',
    threatLevel: 3.8,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'knight',
    cameraAngle: 'level',
    particleIntensity: 0.4,
    palette: {
      primary: 0xd8e0e6,
      secondary: 0x26323d,
      accent: 0x14b8a6,
      eye: 0x22d3ee,
      rimLight: 0x2dd4bf,
      keyLight: 0xf0fdfa,
      particle: 0x5eead4,
      bgHexTop: '#1c2b2e',
      bgHexBottom: '#13181a',
      pieceColor: 0xd4a36a,
      pieceEmissive: 0x000000,
      metalness: 0.4,
      roughness: 0.28,
    },
    cardBorderClass: 'border-stone-700/80 hover:border-teal-400/55',
    badgeClass: 'bg-teal-500/15 text-teal-300 border-teal-400/30',
    threatBarClass: 'bg-teal-400',
    glowHex: '#2dd4bf',
  },
  {
    id: 'bot-1000',
    elo: 1000,
    code: 'BOT-1000',
    avatarUrl: '/avatars/bots/bot-1000.webp',
    tierKey: 'casual',
    archetype: 'humanoid',
    threatLevel: 4.6,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'bishop',
    cameraAngle: 'level',
    particleIntensity: 0.45,
    palette: {
      primary: 0xcbd5e1,
      secondary: 0x1e293b,
      accent: 0x38bdf8,
      eye: 0x38bdf8,
      rimLight: 0x60a5fa,
      keyLight: 0xf8fafc,
      particle: 0x7dd3fc,
      bgHexTop: '#1d2736',
      bgHexBottom: '#12161e',
      pieceColor: 0x94a3b8,
      pieceEmissive: 0x000000,
      metalness: 0.52,
      roughness: 0.3,
    },
    cardBorderClass: 'border-stone-700/80 hover:border-sky-400/60',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
    threatBarClass: 'bg-sky-400',
    glowHex: '#38bdf8',
  },
  {
    id: 'bot-1200',
    elo: 1200,
    code: 'BOT-1200',
    avatarUrl: '/avatars/bots/bot-1200.webp',
    tierKey: 'casual',
    archetype: 'steampunk',
    threatLevel: 5.4,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'bishop',
    cameraAngle: 'level',
    particleIntensity: 0.5,
    palette: {
      primary: 0x9c7b4a,
      secondary: 0x433522,
      accent: 0xeab308,
      eye: 0xfef08a,
      rimLight: 0xf59e0b,
      keyLight: 0xfef3c7,
      particle: 0xfcd34d,
      bgHexTop: '#2c2419',
      bgHexBottom: '#16130f',
      pieceColor: 0xc99c58,
      pieceEmissive: 0x1f1400,
      metalness: 0.78,
      roughness: 0.38,
    },
    cardBorderClass: 'border-stone-700/80 hover:border-amber-400/60',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
    threatBarClass: 'bg-amber-400',
    glowHex: '#f59e0b',
  },
  {
    id: 'bot-1400',
    elo: 1400,
    code: 'BOT-1400',
    avatarUrl: '/avatars/bots/bot-1400.webp',
    tierKey: 'club',
    archetype: 'chrome',
    threatLevel: 6.2,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'rook',
    cameraAngle: 'heroic',
    particleIntensity: 0.55,
    palette: {
      primary: 0xb8c0cc,
      secondary: 0x2d323a,
      accent: 0xf59e0b,
      eye: 0xff8c00,
      rimLight: 0xf97316,
      keyLight: 0xffffff,
      particle: 0xfdba74,
      bgHexTop: '#29241e',
      bgHexBottom: '#151414',
      pieceColor: 0xcbd5e1,
      pieceEmissive: 0x140800,
      metalness: 0.9,
      roughness: 0.18,
    },
    cardBorderClass: 'border-stone-700/80 hover:border-amber-500/65',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
    threatBarClass: 'bg-amber-500',
    glowHex: '#f97316',
  },
  {
    id: 'bot-1600',
    elo: 1600,
    code: 'BOT-1600',
    avatarUrl: '/avatars/bots/bot-1600.webp',
    tierKey: 'club',
    archetype: 'stealth',
    threatLevel: 7,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'rook',
    cameraAngle: 'heroic',
    particleIntensity: 0.65,
    palette: {
      primary: 0x22272e,
      secondary: 0x11151b,
      accent: 0x06b6d4,
      eye: 0x22d3ee,
      rimLight: 0x06b6d4,
      keyLight: 0xdbeafe,
      particle: 0x22d3ee,
      bgHexTop: '#14232c',
      bgHexBottom: '#0d1116',
      pieceColor: 0x334155,
      pieceEmissive: 0x042f3d,
      metalness: 0.82,
      roughness: 0.25,
    },
    cardBorderClass: 'border-stone-700/80 hover:border-cyan-400/65',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
    threatBarClass: 'bg-cyan-400',
    glowHex: '#06b6d4',
  },
  {
    id: 'bot-1800',
    elo: 1800,
    code: 'BOT-1800',
    avatarUrl: '/avatars/bots/bot-1800.webp',
    tierKey: 'advanced',
    archetype: 'sentinel',
    threatLevel: 7.7,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'knight',
    cameraAngle: 'heroic',
    particleIntensity: 0.72,
    palette: {
      primary: 0x44474c,
      secondary: 0x202226,
      accent: 0xef4444,
      eye: 0xff2a2a,
      rimLight: 0xf97316,
      keyLight: 0xf1f5f9,
      particle: 0xf87171,
      bgHexTop: '#2b1e1c',
      bgHexBottom: '#141111',
      pieceColor: 0x52525b,
      pieceEmissive: 0x2a0606,
      metalness: 0.84,
      roughness: 0.35,
    },
    cardBorderClass: 'border-stone-700/80 hover:border-orange-500/70',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-400/30',
    threatBarClass: 'bg-orange-500',
    glowHex: '#ef4444',
  },
  {
    id: 'bot-2000',
    elo: 2000,
    code: 'BOT-2000',
    avatarUrl: '/avatars/bots/bot-2000.webp',
    tierKey: 'advanced',
    archetype: 'valkyr',
    threatLevel: 8.4,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'queen',
    cameraAngle: 'low',
    particleIntensity: 0.82,
    palette: {
      primary: 0x26242d,
      secondary: 0x15131a,
      accent: 0xe11d48,
      eye: 0xff1e4d,
      rimLight: 0xc026d3,
      keyLight: 0xe2e8f0,
      particle: 0xf43f5e,
      bgHexTop: '#26172a',
      bgHexBottom: '#110d14',
      pieceColor: 0x27272a,
      pieceEmissive: 0x4c0519,
      metalness: 0.88,
      roughness: 0.24,
    },
    cardBorderClass: 'border-stone-700/80 hover:border-fuchsia-500/70',
    badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-400/30',
    threatBarClass: 'bg-rose-500',
    glowHex: '#e11d48',
  },
  {
    id: 'bot-2200',
    elo: 2200,
    code: 'BOT-2200',
    avatarUrl: '/avatars/bots/bot-2200.webp',
    tierKey: 'master',
    archetype: 'sovereign',
    threatLevel: 9,
    isBoss: false,
    isFinalBoss: false,
    pieceKind: 'queen',
    cameraAngle: 'low',
    particleIntensity: 0.88,
    palette: {
      primary: 0x1e1d26,
      secondary: 0xd4a441,
      accent: 0xef4444,
      eye: 0xff2233,
      rimLight: 0xf59e0b,
      keyLight: 0xfef3c7,
      particle: 0xfbbf24,
      bgHexTop: '#271e30',
      bgHexBottom: '#100e14',
      pieceColor: 0x1f1d24,
      pieceEmissive: 0x5c3d00,
      metalness: 0.92,
      roughness: 0.2,
    },
    cardBorderClass: 'border-amber-500/35 hover:border-amber-400/80',
    badgeClass: 'bg-violet-500/20 text-violet-200 border-violet-400/35',
    threatBarClass: 'bg-gradient-to-r from-amber-400 to-rose-500',
    glowHex: '#d4a441',
  },
  {
    id: 'bot-2400',
    elo: 2400,
    code: 'BOT-2400',
    avatarUrl: '/avatars/bots/bot-2400.webp',
    tierKey: 'grandmaster',
    archetype: 'titan',
    threatLevel: 9.5,
    isBoss: true,
    isFinalBoss: false,
    pieceKind: 'king',
    cameraAngle: 'low',
    particleIntensity: 0.95,
    palette: {
      primary: 0x262426,
      secondary: 0x141214,
      accent: 0xff4500,
      eye: 0xff3b14,
      rimLight: 0xff4500,
      keyLight: 0xffedd5,
      particle: 0xf97316,
      bgHexTop: '#331712',
      bgHexBottom: '#120b0a',
      pieceColor: 0x231b1b,
      pieceEmissive: 0x9a1a00,
      metalness: 0.88,
      roughness: 0.3,
    },
    cardBorderClass: 'border-rose-600/45 hover:border-rose-500/85',
    badgeClass: 'bg-rose-600/25 text-rose-200 border-rose-500/45',
    threatBarClass: 'bg-gradient-to-r from-orange-500 to-rose-600',
    glowHex: '#ff4500',
  },
  {
    id: 'bot-2800',
    elo: 2800,
    code: 'BOT-2800',
    avatarUrl: '/avatars/bots/bot-2800.webp',
    tierKey: 'grandmaster',
    archetype: 'nemesis',
    threatLevel: 10,
    isBoss: true,
    isFinalBoss: true,
    pieceKind: 'king',
    cameraAngle: 'low',
    particleIntensity: 1.0,
    palette: {
      primary: 0x1b191c,
      secondary: 0x0d0b0e,
      accent: 0xff1e00,
      eye: 0xff1400,
      rimLight: 0xff2a00,
      keyLight: 0xffc8a2,
      particle: 0xff5500,
      bgHexTop: '#3e120b',
      bgHexBottom: '#0e0706',
      pieceColor: 0x1c1414,
      pieceEmissive: 0xcc2200,
      metalness: 0.9,
      roughness: 0.28,
    },
    cardBorderClass: 'border-red-600/55 hover:border-red-500',
    badgeClass: 'bg-red-600/30 text-red-100 border-red-500/55',
    threatBarClass: 'bg-gradient-to-r from-amber-400 via-orange-500 to-red-600',
    glowHex: '#ff1e00',
  },
];

const BY_ID = new Map(BOT_CATALOG.map((item) => [item.id, item]));
const BY_ELO = new Map(BOT_CATALOG.map((item) => [item.elo, item]));

export function getBotVisualById(id: string): BotVisualSpec {
  return BY_ID.get(id) ?? BY_ID.get('bot-800') ?? BOT_CATALOG[0]!;
}

export function getBotVisualByElo(elo?: number): BotVisualSpec | null {
  if (elo === undefined) return null;
  return BY_ELO.get(elo) ?? null;
}

export function matchesBotFilter(spec: BotVisualSpec, filter: BotFilterGroup): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'beginner':
      return spec.tierKey === 'beginner';
    case 'club':
      return spec.tierKey === 'casual' || spec.tierKey === 'club';
    case 'advanced':
      return spec.tierKey === 'advanced' || spec.tierKey === 'master';
    case 'boss':
      return spec.isBoss;
  }
}

export function getBotProfileForSpec(spec: BotVisualSpec): BotProfile {
  return (
    BOT_PROFILES.find((p) => p.id === spec.id) ??
    BOT_PROFILES.find((p) => p.id === 'bot-800') ??
    BOT_PROFILES[0]!
  );
}
