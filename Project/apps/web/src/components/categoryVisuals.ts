import type { MoveCategory } from '@chess/review-core';

export interface CategoryVisual {
  symbol: string;
  bgClass: string;
  textClass: string;
  hex: string;
}

export const CATEGORY_VISUALS: Record<MoveCategory, CategoryVisual> = {
  brilliant: {
    symbol: '!!',
    bgClass: 'bg-[#1baca6]',
    textClass: 'text-[#1baca6]',
    hex: '#1baca6',
  },
  great: {
    symbol: '!',
    bgClass: 'bg-[#5c8bb0]',
    textClass: 'text-[#5c8bb0]',
    hex: '#5c8bb0',
  },
  best: {
    symbol: '★',
    bgClass: 'bg-[#96bc4b]',
    textClass: 'text-[#96bc4b]',
    hex: '#96bc4b',
  },
  excellent: {
    symbol: '✓',
    bgClass: 'bg-[#81b64c]',
    textClass: 'text-[#81b64c]',
    hex: '#81b64c',
  },
  good: {
    symbol: 'B',
    bgClass: 'bg-[#95af8a]',
    textClass: 'text-[#95af8a]',
    hex: '#95af8a',
  },
  book: {
    symbol: 'B',
    bgClass: 'bg-[#a88865]',
    textClass: 'text-[#a88865]',
    hex: '#a88865',
  },
  inaccuracy: {
    symbol: '?!',
    bgClass: 'bg-[#f7c045]',
    textClass: 'text-[#f7c045]',
    hex: '#f7c045',
  },
  mistake: {
    symbol: '?',
    bgClass: 'bg-[#e6912c]',
    textClass: 'text-[#e6912c]',
    hex: '#e6912c',
  },
  miss: {
    symbol: '✕',
    bgClass: 'bg-[#ee6b5b]',
    textClass: 'text-[#ee6b5b]',
    hex: '#ee6b5b',
  },
  blunder: {
    symbol: '??',
    bgClass: 'bg-[#ca3431]',
    textClass: 'text-[#ca3431]',
    hex: '#ca3431',
  },
};

export const PRIMARY_REVIEW_CATEGORIES: readonly MoveCategory[] = [
  'brilliant',
  'great',
  'best',
  'mistake',
  'miss',
  'blunder',
];
