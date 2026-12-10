export type TimeControlCategory = 'bullet' | 'blitz' | 'rapid' | 'casual';
export type TimeControlKey = '1+0' | '2+1' | '3+2' | '5+0' | '10+0' | '15+10' | 'unlimited';

export interface TimeControlSpec {
  key: TimeControlKey;
  category: TimeControlCategory;
  initialTimeMs: number | null;
  incrementMs: number;
  rankedAllowed: boolean;
}

export const TIME_CONTROLS: Record<TimeControlKey, TimeControlSpec> = {
  '1+0': {
    key: '1+0',
    category: 'bullet',
    initialTimeMs: 60_000,
    incrementMs: 0,
    rankedAllowed: true,
  },
  '2+1': {
    key: '2+1',
    category: 'bullet',
    initialTimeMs: 120_000,
    incrementMs: 1_000,
    rankedAllowed: true,
  },
  '3+2': {
    key: '3+2',
    category: 'blitz',
    initialTimeMs: 180_000,
    incrementMs: 2_000,
    rankedAllowed: true,
  },
  '5+0': {
    key: '5+0',
    category: 'blitz',
    initialTimeMs: 300_000,
    incrementMs: 0,
    rankedAllowed: true,
  },
  '10+0': {
    key: '10+0',
    category: 'rapid',
    initialTimeMs: 600_000,
    incrementMs: 0,
    rankedAllowed: true,
  },
  '15+10': {
    key: '15+10',
    category: 'rapid',
    initialTimeMs: 900_000,
    incrementMs: 10_000,
    rankedAllowed: true,
  },
  unlimited: {
    key: 'unlimited',
    category: 'casual',
    initialTimeMs: null,
    incrementMs: 0,
    rankedAllowed: false,
  },
};

export function getTimeControl(key: string): TimeControlSpec | null {
  if (key in TIME_CONTROLS) {
    return TIME_CONTROLS[key as TimeControlKey];
  }
  return null;
}
