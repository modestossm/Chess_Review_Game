import { Crown } from 'lucide-react';

interface BotVictoryBadgeProps {
  wins: number;
  title?: string;
  variant?: 'overlay' | 'inline';
  testId?: string;
}

export function BotVictoryBadge({
  wins,
  title,
  variant = 'overlay',
  testId,
}: BotVictoryBadgeProps) {
  if (wins <= 0) return null;

  const styleClass =
    variant === 'overlay'
      ? 'border-amber-300/35 bg-black/38 backdrop-blur-sm text-amber-200/95'
      : 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300';

  const iconClass =
    variant === 'overlay'
      ? 'text-amber-300'
      : 'text-amber-600 dark:text-amber-300';

  return (
    <span
      data-testid={testId}
      title={title}
      className={`inline-flex items-center justify-center gap-1 px-2 py-1 rounded-full border leading-none select-none shrink-0 ${styleClass}`}
    >
      <Crown className={`w-3 h-3 shrink-0 block ${iconClass}`} strokeWidth={2.2} />
      <span className="font-mono text-[11px] font-bold leading-none tabular-nums">
        {wins}x
      </span>
    </span>
  );
}
