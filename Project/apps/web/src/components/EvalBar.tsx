import type { NormalizedScore } from '@chess/engine-adapter';
import { formatScore } from '@chess/review-core';

interface EvalBarProps {
  score: NormalizedScore;
  whiteWinPercent: number;
  flipped?: boolean;
  className?: string;
}

export function EvalBar({
  score,
  whiteWinPercent,
  flipped = false,
  className = '',
}: EvalBarProps) {
  const clampedWhite = Math.min(97, Math.max(3, whiteWinPercent));
  const whiteFavored = score.value >= 0;
  const scoreLabel = formatScore(score);

  const whiteFillStyle = { height: `${clampedWhite}%` };
  const blackFillStyle = { height: `${100 - clampedWhite}%` };

  const whiteAtBottom = !flipped;

  return (
    <div
      data-testid="eval-bar"
      aria-label={`Evaluation ${scoreLabel}`}
      className={`relative w-6 sm:w-7 shrink-0 rounded-none sm:rounded-[2px] overflow-hidden border-y border-r sm:border border-stone-300 dark:border-stone-700 bg-stone-800 flex flex-col select-none ${className}`}
    >
      {whiteAtBottom ? (
        <>
          <div
            style={blackFillStyle}
            className="w-full bg-[#2b2926] transition-[height] duration-300 ease-out"
          />
          <div
            style={whiteFillStyle}
            className="w-full bg-[#f0ede5] transition-[height] duration-300 ease-out"
          />
        </>
      ) : (
        <>
          <div
            style={whiteFillStyle}
            className="w-full bg-[#f0ede5] transition-[height] duration-300 ease-out"
          />
          <div
            style={blackFillStyle}
            className="w-full bg-[#2b2926] transition-[height] duration-300 ease-out"
          />
        </>
      )}

      <span
        data-testid="eval-bar-score"
        className={`absolute left-0 right-0 text-center font-mono text-[8px] sm:text-[9px] font-bold leading-none px-0.5 pointer-events-none ${
          whiteFavored
            ? whiteAtBottom
              ? 'bottom-1 text-stone-900'
              : 'top-1 text-stone-900'
            : whiteAtBottom
              ? 'top-1 text-stone-100'
              : 'bottom-1 text-stone-100'
        }`}
      >
        {scoreLabel}
      </span>
    </div>
  );
}
