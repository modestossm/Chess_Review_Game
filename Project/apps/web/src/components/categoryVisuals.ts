import type { MoveCategory } from '@chess/review-core';

export interface CategoryVisual {
  symbol: string;
  bgClass: string;
  badgeClass: string;
  textClass: string;
  hex: string;
}

const MEDAL_FINISH =
  'shadow-[inset_0_1px_0.5px_rgba(255,255,255,0.30),inset_0_-1.5px_2px_rgba(0,0,0,0.22),0_1.5px_4px_rgba(0,0,0,0.28)]';

export const CATEGORY_VISUALS: Record<MoveCategory, CategoryVisual> = {
  brilliant: {
    symbol: '!!',
    bgClass: 'bg-[#1eb9b1]',
    badgeClass: `bg-gradient-to-b from-[#28cec5] to-[#159d97] ${MEDAL_FINISH}`,
    textClass: 'text-[#1eb9b1]',
    hex: '#1eb9b1',
  },
  great: {
    symbol: '!',
    bgClass: 'bg-[#5b8fbf]',
    badgeClass: `bg-gradient-to-b from-[#6ba1cf] to-[#4879a6] ${MEDAL_FINISH}`,
    textClass: 'text-[#5b8fbf]',
    hex: '#5b8fbf',
  },
  best: {
    symbol: '★',
    bgClass: 'bg-[#85b642]',
    badgeClass: `bg-gradient-to-b from-[#98c750] to-[#72a434] ${MEDAL_FINISH}`,
    textClass: 'text-[#76a937] dark:text-[#85b642]',
    hex: '#85b642',
  },
  excellent: {
    symbol: '✓',
    bgClass: 'bg-[#78af4a]',
    badgeClass: `bg-gradient-to-b from-[#8ac15a] to-[#649b39] ${MEDAL_FINISH}`,
    textClass: 'text-[#6da53e] dark:text-[#78af4a]',
    hex: '#78af4a',
  },
  good: {
    symbol: '✓',
    bgClass: 'bg-[#849f7b]',
    badgeClass: `bg-gradient-to-b from-[#96b08c] to-[#748f6b] ${MEDAL_FINISH}`,
    textClass: 'text-[#77936e] dark:text-[#8fa886]',
    hex: '#849f7b',
  },
  book: {
    symbol: 'B',
    bgClass: 'bg-[#a88660]',
    badgeClass: `bg-gradient-to-b from-[#ba9972] to-[#92714d] ${MEDAL_FINISH}`,
    textClass: 'text-[#9e7c56] dark:text-[#b4926c]',
    hex: '#a88660',
  },
  inaccuracy: {
    symbol: '?!',
    bgClass: 'bg-[#e7af2c]',
    badgeClass: `bg-gradient-to-b from-[#f5c344] to-[#d99b18] ${MEDAL_FINISH}`,
    textClass: 'text-[#d99f1c] dark:text-[#f0bc3c]',
    hex: '#e7af2c',
  },
  mistake: {
    symbol: '?',
    bgClass: 'bg-[#df8726]',
    badgeClass: `bg-gradient-to-b from-[#f09a38] to-[#cc7214] ${MEDAL_FINISH}`,
    textClass: 'text-[#d97d1d] dark:text-[#eb9232]',
    hex: '#df8726',
  },
  miss: {
    symbol: '✕',
    bgClass: 'bg-[#e56151]',
    badgeClass: `bg-gradient-to-b from-[#f47463] to-[#d44d3e] ${MEDAL_FINISH}`,
    textClass: 'text-[#e05848] dark:text-[#f06d5d]',
    hex: '#e56151',
  },
  blunder: {
    symbol: '??',
    bgClass: 'bg-[#cc3532]',
    badgeClass: `bg-gradient-to-b from-[#e04642] to-[#b52421] ${MEDAL_FINISH}`,
    textClass: 'text-[#cc3532] dark:text-[#e24b47]',
    hex: '#cc3532',
  },
};
