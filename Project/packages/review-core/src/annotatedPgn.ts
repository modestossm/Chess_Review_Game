import type { MoveRecord } from '@chess/chess-core';
import type { BasicGameReview } from './basicReview.js';
import type { MoveCategory } from './classification.js';
import { formatScore } from './math.js';

const CATEGORY_NAGS: Partial<Record<MoveCategory, string>> = {
  brilliant: '$3',
  great: '$1',
  inaccuracy: '$6',
  mistake: '$2',
  miss: '$2',
  blunder: '$4',
};

const CATEGORY_LABELS_EN: Record<MoveCategory, string> = {
  brilliant: 'Brilliant',
  great: 'Great',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  book: 'Book',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  miss: 'Miss',
  blunder: 'Blunder',
};

export interface AnnotatedPgnMetadata {
  white?: string;
  black?: string;
  result?: string;
  event?: string;
  date?: string;
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/"/g, "'").replace(/\r?\n/g, ' ');
}

function formatVariationLine(startPly: number, startColor: 'w' | 'b', pvSan: string[]): string {
  const parts: string[] = [];
  let moveNum = Math.floor((startPly - 1) / 2) + 1;
  let color = startColor;

  for (let i = 0; i < pvSan.length; i += 1) {
    const san = pvSan[i]!;
    if (color === 'w') {
      parts.push(`${moveNum}. ${san}`);
      color = 'b';
    } else {
      if (i === 0) {
        parts.push(`${moveNum}... ${san}`);
      } else {
        parts.push(san);
      }
      color = 'w';
      moveNum += 1;
    }
  }
  return parts.join(' ');
}

/**
 * Exports a reviewed game as an annotated PGN including ECO headers, accuracy tags,
 * NAG symbols ($1-$6), `[%eval ...]` comments, and principal variation alternatives.
 */
export function exportAnnotatedPgn(
  moves: readonly MoveRecord[],
  review: BasicGameReview,
  metadata: AnnotatedPgnMetadata = {},
): string {
  const headers: [string, string][] = [
    ['Event', metadata.event ?? 'Chess Review Game'],
    ['Site', 'Chess Review Game (Local)'],
    ['Date', metadata.date ?? new Date().toISOString().slice(0, 10).replace(/-/g, '.')],
    ['White', metadata.white ?? 'White'],
    ['Black', metadata.black ?? 'Black'],
    ['Result', metadata.result ?? '*'],
    ['Annotator', `Chess Review Game (Stockfish D${review.depth})`],
    ['WhiteAccuracy', `${review.accuracyWhite}%`],
    ['BlackAccuracy', `${review.accuracyBlack}%`],
  ];

  if (review.opening) {
    headers.push(['ECO', review.opening.eco]);
    headers.push(['Opening', review.opening.name]);
  }

  const headerBlock = headers
    .map(([key, val]) => `[${key} "${sanitizeHeaderValue(val)}"]`)
    .join('\n');

  const tokens: string[] = [];
  for (let i = 0; i < moves.length; i += 1) {
    const move = moves[i]!;
    const reviewed = review.moves[i];

    if (move.color === 'w') {
      tokens.push(`${move.moveNumber}.`);
    } else if (i === 0) {
      tokens.push(`${move.moveNumber}...`);
    }

    const cat = reviewed?.category ?? 'good';
    const nag = CATEGORY_NAGS[cat];
    tokens.push(nag ? `${move.san} ${nag}` : move.san);

    if (reviewed) {
      const evalTag = `[%eval ${formatScore(reviewed.evalAfter)}]`;
      tokens.push(`{ ${evalTag} ${CATEGORY_LABELS_EN[cat]} }`);

      const isSuboptimal =
        cat === 'inaccuracy' || cat === 'mistake' || cat === 'miss' || cat === 'blunder';
      if (isSuboptimal && reviewed.pvSan && reviewed.pvSan.length > 0) {
        const line = formatVariationLine(move.ply, move.color, reviewed.pvSan);
        if (line) {
          tokens.push(`(${line})`);
        }
      }
    }
  }

  tokens.push(metadata.result ?? '*');
  return `${headerBlock}\n\n${tokens.join(' ')}\n`;
}
