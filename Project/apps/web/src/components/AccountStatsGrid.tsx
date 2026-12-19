import type { ApiGameStats } from '../services/apiClient';
import { useI18n } from '../i18n/I18nContext';

interface AccountStatsGridProps {
  stats: ApiGameStats;
  className?: string;
}

export function AccountStatsGrid({ stats, className = '' }: AccountStatsGridProps) {
  const { t } = useI18n();

  const items = [
    {
      label: t.account.statsGames,
      value: stats.totalGames,
      tone: 'bg-surface-subtle border-line-subtle text-stone-900 dark:text-stone-100',
    },
    {
      label: t.account.statsReviewed,
      value: stats.reviewedGames,
      tone: 'bg-surface-subtle border-line-subtle text-stone-900 dark:text-stone-100',
    },
    {
      label: t.account.statsWins,
      value: stats.wins,
      tone: 'bg-emerald-500/8 border-emerald-500/25 text-emerald-700 dark:text-emerald-400',
    },
    {
      label: t.account.statsLosses,
      value: stats.losses,
      tone: 'bg-rose-500/8 border-rose-500/25 text-rose-700 dark:text-rose-400',
    },
    {
      label: t.account.statsDraws,
      value: stats.draws,
      tone: 'bg-surface-subtle border-line-subtle text-stone-700 dark:text-stone-300',
    },
  ];

  return (
    <div className={`grid grid-cols-2 sm:grid-cols-5 gap-2 text-center ${className}`}>
      {items.map((item) => (
        <div
          key={item.label}
          className={`rounded-md border px-2 py-2 flex flex-col items-center justify-center ${item.tone}`}
        >
          <p className="text-sm sm:text-base font-bold font-mono tabular-nums leading-tight">
            {item.value}
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate max-w-full">
            {item.label}
          </p>
        </div>
      ))}
    </div>
  );
}
