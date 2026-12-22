import { z } from 'zod';

export const RANKED_CATEGORIES = ['bullet', 'blitz', 'rapid'] as const;
export type RankedCategory = (typeof RANKED_CATEGORIES)[number];

export const TIME_CONTROL_CATEGORIES = [...RANKED_CATEGORIES, 'casual'] as const;
export type TimeControlCategory = (typeof TIME_CONTROL_CATEGORIES)[number];

export const RANKED_TIME_CONTROL_KEYS = [
  '1+0',
  '1+1',
  '2+1',
  '3+0',
  '3+2',
  '5+0',
  '10+0',
  '10+5',
  '15+10',
] as const;
export type RankedTimeControlKey = (typeof RANKED_TIME_CONTROL_KEYS)[number];

export const ALL_TIME_CONTROL_KEYS = [...RANKED_TIME_CONTROL_KEYS, 'unlimited'] as const;
export type TimeControlKey = (typeof ALL_TIME_CONTROL_KEYS)[number];

export const timeControlKeySchema = z.enum(ALL_TIME_CONTROL_KEYS);
export const rankedTimeControlKeySchema = z.enum(RANKED_TIME_CONTROL_KEYS);
export const rankedCategorySchema = z.enum(RANKED_CATEGORIES);

export interface TimeControlSpec {
  key: TimeControlKey;
  label: string;
  category: TimeControlCategory;
  initialTimeMs: number | null;
  incrementMs: number;
  rankedAllowed: boolean;
}

export const TIME_CONTROLS: Readonly<Record<TimeControlKey, TimeControlSpec>> = {
  '1+0': {
    key: '1+0',
    label: '1+0',
    category: 'bullet',
    initialTimeMs: 60_000,
    incrementMs: 0,
    rankedAllowed: true,
  },
  '1+1': {
    key: '1+1',
    label: '1+1',
    category: 'bullet',
    initialTimeMs: 60_000,
    incrementMs: 1_000,
    rankedAllowed: true,
  },
  '2+1': {
    key: '2+1',
    label: '2+1',
    category: 'bullet',
    initialTimeMs: 120_000,
    incrementMs: 1_000,
    rankedAllowed: true,
  },
  '3+0': {
    key: '3+0',
    label: '3+0',
    category: 'blitz',
    initialTimeMs: 180_000,
    incrementMs: 0,
    rankedAllowed: true,
  },
  '3+2': {
    key: '3+2',
    label: '3+2',
    category: 'blitz',
    initialTimeMs: 180_000,
    incrementMs: 2_000,
    rankedAllowed: true,
  },
  '5+0': {
    key: '5+0',
    label: '5+0',
    category: 'blitz',
    initialTimeMs: 300_000,
    incrementMs: 0,
    rankedAllowed: true,
  },
  '10+0': {
    key: '10+0',
    label: '10+0',
    category: 'rapid',
    initialTimeMs: 600_000,
    incrementMs: 0,
    rankedAllowed: true,
  },
  '10+5': {
    key: '10+5',
    label: '10+5',
    category: 'rapid',
    initialTimeMs: 600_000,
    incrementMs: 5_000,
    rankedAllowed: true,
  },
  '15+10': {
    key: '15+10',
    label: '15+10',
    category: 'rapid',
    initialTimeMs: 900_000,
    incrementMs: 10_000,
    rankedAllowed: true,
  },
  unlimited: {
    key: 'unlimited',
    label: '∞',
    category: 'casual',
    initialTimeMs: null,
    incrementMs: 0,
    rankedAllowed: false,
  },
};

export const TIME_CONTROL_LIST: readonly TimeControlSpec[] = ALL_TIME_CONTROL_KEYS.map(
  (key) => TIME_CONTROLS[key],
);

export function getTimeControl(key: string): TimeControlSpec | null {
  if (key in TIME_CONTROLS) {
    return TIME_CONTROLS[key as TimeControlKey];
  }
  return null;
}

/**
 * Formats a chess clock remaining time in milliseconds (`mm:ss` or `ss.t` below 10s, `∞` for unlimited).
 */
export function formatClockMs(ms: number | null): string {
  if (ms === null) return '∞';
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (totalSec < 10) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${secs}.${tenths}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
