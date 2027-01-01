import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { loadBilling, loadTenantSummaries } from '@/lib/data/platform';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { LiveRefresh } from '@/components/console/live';
import { SnackCards } from '@/components/console/snack-cards';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Mes restaurants' };

export default function SnacksPage(props: PageProps<'/console/restaurants'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <List searchParams={props.searchParams} />
    </Suspense>
  );
}

const FILTERS = [
  ['all', 'Tous'],
  ['live', 'En ligne'],
  ['pending_review', 'Prêts à vérifier'],
  ['configuring', 'En configuration'],
  ['draft', 'Brouillons'],
  ['paused', 'En pause'],
  ['suspended', 'Suspendus'],
  ['archived', 'Archivés'],
] as const;

async function List({ searchParams }: Pick<PageProps<'/console/restaurants'>, 'searchParams'>) {
  await connection();
  const sp = await searchParams;
  const filter = typeof sp.status === 'string' && FILTERS.some(([k]) => k === sp.status) ? sp.status : 'all';
  const [all, billing] = await Promise.all([loadTenantSummaries(), loadBilling()]);
  const rows = all.filter((t) => filter === 'all' || t.status === filter);

  return (
    <>
      <PageHeader
        title="Mes restaurants"
        actions={
          <>
            <LiveRefresh seconds={20} />
            <Link href="/console/restaurants/new" className={buttonClasses('primary', 'md')}>
              <Plus className="size-4" aria-hidden />
              Nouveau restaurant
            </Link>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filtrer par statut">
        {FILTERS.filter(([key]) => key === 'all' || key === filter || all.some((t) => t.status === key)).map(([key, label]) => (
          <Link key={key} href={key === 'all' ? '/console/restaurants' : `/console/restaurants?status=${key}`} role="tab" aria-selected={filter === key} className={`rounded-full border px-4 py-2 text-sm font-bold transition ${filter === key ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:border-ink/30'}`}>
            {label} <span className="opacity-70">{key === 'all' ? all.length : all.filter((t) => t.status === key).length}</span>
          </Link>
        ))}
      </div>
      <SnackCards rows={rows} billing={billing} />
    </>
  );
}
