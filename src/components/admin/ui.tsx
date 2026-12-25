import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[15px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({
  title,
  description,
  actions,
  children,
  className,
  padded = true,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section className={cn('rounded-card border border-line bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)]', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-base font-bold">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={cn(padded && 'p-5')}>{children}</div>
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'neutral' | 'up' | 'down';
}) {
  return (
    <div className="h-full rounded-card border border-line bg-surface p-4 sm:p-5">
      <p className="text-sm font-semibold leading-tight text-muted">{label}</p>
      <p className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums sm:text-3xl">{value}</p>
      {hint && (
        <p className={cn('mt-1.5 text-sm font-semibold', tone === 'up' && 'text-ok', tone === 'down' && 'text-danger', tone === 'neutral' && 'text-muted')}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 rounded-card border border-dashed border-line px-6 py-12 text-center">
      <p className="font-bold">{title}</p>
      {text && <p className="max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[15px] sm:min-w-[560px]">{children}</table>
    </div>
  );
}

export const th = 'border-b border-line px-2.5 py-3 text-xs font-bold sm:px-4 uppercase tracking-wide text-muted';
export const td = 'border-b border-line/70 px-2.5 py-3 align-middle sm:px-4';

export function PageSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-busy="true">
      <div className="h-9 w-64 rounded-lg bg-ink/[0.08]" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 rounded-card bg-ink/[0.06]" />
        ))}
      </div>
      <div className="h-64 rounded-card bg-ink/[0.06]" />
    </div>
  );
}
