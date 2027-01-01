import Link from 'next/link';
import { ExternalLink, Settings } from 'lucide-react';
import type { BillingRow, TenantSummary } from '@/lib/data/platform';
import { buttonClasses } from '@/components/ui/button';
import { Badge } from '@/components/ui/field';
import { cn } from '@/lib/utils';
import { SnackFacts, SnackStatus } from './snack-table';

/** « Mes snacks » : une carte par snack, avec son état et ce qu’on peut faire dessus. */
export function SnackCards({ rows, billing }: { rows: TenantSummary[]; billing: BillingRow[] }) {
  const billingBy = new Map(billing.map((b) => [b.tenantId, b]));
  if (rows.length === 0) return <p className="rounded-card border border-line bg-surface p-5 text-sm text-muted">Aucun restaurant ici.</p>;
  return (
    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {rows.map((t) => (
        <li key={t.id} className="flex flex-col rounded-card border border-line bg-surface p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-ink text-lg font-extrabold text-bg" aria-hidden>
              {t.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-extrabold leading-tight">{t.name}</h2>
              <p className="truncate text-xs text-muted">/{t.slug}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <SnackStatus t={t} />
            {t.isDemo && <Badge tone="neutral">Démo</Badge>}
          </div>
          <SnackFacts t={t} billing={billingBy.get(t.id)} />
          <div className="mt-5 flex gap-2">
            <Link href={`/console/restaurants/${t.slug}`} className={cn(buttonClasses('primary', 'md'), 'flex-1')}>
              <Settings className="size-4" aria-hidden />
              Gérer
            </Link>
            <a href={`/fr/${t.slug}`} target="_blank" rel="noopener noreferrer" className={buttonClasses('secondary', 'md')}>
              <ExternalLink className="size-4" aria-hidden />
              Voir le site
            </a>
          </div>
        </li>
      ))}
    </ul>
  );
}
