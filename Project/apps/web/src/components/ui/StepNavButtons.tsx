import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface StepNavButtonsProps {
  current: number;
  total: number;
  disableBackward: boolean;
  disableForward: boolean;
  isFiltered?: boolean;
  size?: 'sm' | 'md';
  onFirst: () => void;
  onPrev: () => void;
  onNext: () => void;
  onLast: () => void;
  testIdPrefix?: string;
}

export function StepNavButtons({
  current,
  total,
  disableBackward,
  disableForward,
  isFiltered = false,
  size = 'md',
  onFirst,
  onPrev,
  onNext,
  onLast,
  testIdPrefix,
}: StepNavButtonsProps) {
  const btnClass =
    size === 'sm'
      ? 'w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center border border-line-strong bg-surface-card text-stone-800 dark:text-stone-100 hover:bg-surface-inset active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer'
      : 'w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center border border-line-strong bg-surface-card text-stone-800 dark:text-stone-100 hover:bg-surface-inset active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer';

  return (
    <div className="flex items-center justify-center gap-1.5 shrink-0">
      <button
        type="button"
        data-testid={testIdPrefix ? `${testIdPrefix}-first-btn` : 'first-ply-btn'}
        onClick={onFirst}
        disabled={disableBackward}
        className={btnClass}
        aria-label="First move"
      >
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true">
          <rect x="2" y="3.5" width="1.8" height="9" rx="0.6" />
          <path d="M9.2 3.8L4.8 8l4.4 4.2V3.8z" />
          <path d="M13.8 3.8L9.4 8l4.4 4.2V3.8z" />
        </svg>
      </button>

      <button
        type="button"
        data-testid={testIdPrefix ? `${testIdPrefix}-prev-btn` : 'prev-ply-btn'}
        onClick={onPrev}
        disabled={disableBackward}
        className={btnClass}
        aria-label="Previous move"
      >
        <ChevronLeft className="w-4 h-4 stroke-[2.25]" />
      </button>

      <span
        data-testid={testIdPrefix ? `${testIdPrefix}-counter` : 'review-ply-counter'}
        className={`min-w-[44px] text-center font-mono text-xs sm:text-sm font-semibold tabular-nums select-none px-0.5 ${
          isFiltered
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-stone-900 dark:text-stone-50'
        }`}
      >
        {current}/{total}
      </span>

      <button
        type="button"
        data-testid={testIdPrefix ? `${testIdPrefix}-next-btn` : 'next-ply-btn'}
        onClick={onNext}
        disabled={disableForward}
        className={btnClass}
        aria-label="Next move"
      >
        <ChevronRight className="w-4 h-4 stroke-[2.25]" />
      </button>

      <button
        type="button"
        data-testid={testIdPrefix ? `${testIdPrefix}-last-btn` : 'last-ply-btn'}
        onClick={onLast}
        disabled={disableForward}
        className={btnClass}
        aria-label="Last move"
      >
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true">
          <path d="M2.2 3.8L6.6 8l-4.4 4.2V3.8z" />
          <path d="M6.8 3.8L11.2 8l-4.4 4.2V3.8z" />
          <rect x="12.2" y="3.5" width="1.8" height="9" rx="0.6" />
        </svg>
      </button>
    </div>
  );
}
