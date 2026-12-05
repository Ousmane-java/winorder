import Link from 'next/link';
import { cn } from '@/lib/utils';
import { buttonClasses } from '@/components/ui/button';
import type { PeriodChoice } from '@/lib/stats-report';

const inputCls =
  'h-11 rounded-[10px] border border-line bg-surface px-3 text-[15px] focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15';

/** Choix de la période du Bilan : Aujourd'hui / Hier / Ce mois, ou un jour ou un mois précis (formulaires simples, sans JavaScript). */
export function StatsPeriodBar({
  basePath,
  choice,
  today,
  selectedDate,
  selectedMonth,
}: {
  basePath: string;
  choice: PeriodChoice;
  today: string;
  selectedDate: string | null;
  selectedMonth: string | null;
}) {
  const tabs = [
    { id: 'today', label: 'Aujourd’hui', href: basePath },
    { id: 'yesterday', label: 'Hier', href: basePath + '?p=yesterday' },
    { id: 'month', label: 'Ce mois', href: basePath + '?p=month' },
  ] as const;

  return (
    <div className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-4">
      <div className="flex rounded-full border border-line bg-surface p-1" role="group" aria-label="Période du bilan">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={t.href}
            aria-current={choice === t.id ? 'true' : undefined}
            className={cn('rounded-full px-4 py-2 text-sm font-bold transition', choice === t.id ? 'bg-ink text-bg' : 'text-muted hover:text-ink')}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <form method="get" action={basePath} className="flex items-end gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">Un jour précis</span>
          <input type="date" name="date" max={today} defaultValue={choice === 'date' ? selectedDate ?? '' : ''} required className={inputCls} />
        </label>
        <button type="submit" className={buttonClasses('secondary', 'md')}>Voir</button>
      </form>

      <form method="get" action={basePath} className="flex items-end gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">Un mois précis</span>
          <input type="month" name="month" max={today.slice(0, 7)} defaultValue={choice === 'pick-month' ? selectedMonth ?? '' : ''} required className={inputCls} />
        </label>
        <button type="submit" className={buttonClasses('secondary', 'md')}>Voir</button>
      </form>
    </div>
  );
}
