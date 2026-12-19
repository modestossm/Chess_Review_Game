import type { ReactNode } from 'react';

export interface CardProps {
  className?: string;
  subtle?: boolean;
  testId?: string;
  children: ReactNode;
}

export function Card({ className = '', subtle = false, testId, children }: CardProps) {
  return (
    <div
      data-testid={testId}
      className={`rounded-xl border border-line-subtle ${
        subtle ? 'bg-surface-subtle' : 'bg-surface-card'
      } ${className}`}
    >
      {children}
    </div>
  );
}

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  subtitle,
  icon,
  actions,
  className = '',
}: PageHeaderProps) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 ${className}`}>
      <div className="min-w-0">
        <h1 className="text-lg sm:text-xl font-semibold tracking-tight flex items-center gap-2 text-stone-900 dark:text-stone-100">
          {icon}
          <span className="truncate">{title}</span>
        </h1>
        {subtitle && (
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 mt-0.5">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
