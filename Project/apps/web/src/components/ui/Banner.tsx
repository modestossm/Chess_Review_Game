import type { ReactNode } from 'react';

export type BannerTone = 'info' | 'success' | 'warning' | 'error';

const TONE_CLASSES: Record<BannerTone, string> = {
  info: 'border-line-strong bg-surface-subtle text-stone-700 dark:text-stone-200',
  success:
    'border-emerald-600/30 bg-emerald-500/8 text-emerald-800 dark:text-emerald-300',
  warning:
    'border-amber-500/35 bg-amber-500/8 text-amber-800 dark:text-amber-300',
  error: 'border-rose-500/35 bg-rose-500/8 text-rose-700 dark:text-rose-300',
};

export interface BannerProps {
  tone?: BannerTone;
  className?: string;
  testId?: string;
  children: ReactNode;
}

export function Banner({ tone = 'info', className = '', testId, children }: BannerProps) {
  return (
    <div
      data-testid={testId}
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </div>
  );
}
