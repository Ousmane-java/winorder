import Link from 'next/link';
import { cn } from '@/lib/utils';

/** « Mes chiffres » : le détail d’un jour ou d’un mois, ou l’évolution sur plusieurs semaines. */
export function FiguresTabs({ slug, current }: { slug: string; current: 'day' | 'trend' }) {
  const tabs = [
    { key: 'day', href: `/admin/${slug}/service-report`, label: 'Jour ou mois' },
    { key: 'trend', href: `/admin/${slug}/reports`, label: 'Évolution' },
  ] as const;
  return (
    <nav className="mb-6 flex gap-1 border-b border-line print:hidden" aria-label="Mes chiffres">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={current === t.key ? 'page' : undefined}
          className={cn('-mb-px border-b-2 px-4 py-3 text-[15px] font-bold transition', current === t.key ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink')}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
