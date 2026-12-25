import { Suspense } from 'react';
import { SCREEN_SILENCE_MS } from '@/lib/service';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { emptyDaily, loadTenantDaily, loadTenantSummaries, windowDays } from '@/lib/data/platform';
import { buttonClasses } from '@/components/ui/button';
import { Badge } from '@/components/ui/field';
import { euro } from '@/components/admin/charts';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { LiveRefresh } from '@/components/console/live';
import { Spark, TenantStatus, Td, Th, ago, isRecent } from '@/components/console/ui';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Snacks' };

export default function SnacksPage(props: PageProps<'/console/snacks'>) {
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

async function List({ searchParams }: Pick<PageProps<'/console/snacks'>, 'searchParams'>) {
  await connection();
  const sp = await searchParams;
  const filter = typeof sp.status === 'string' && FILTERS.some(([k]) => k === sp.status) ? sp.status : 'all';
  const [all, daily, w7] = await Promise.all([loadTenantSummaries(windowDays(30)), loadTenantDaily(14), loadTenantSummaries(windowDays(7))]);
  const seen = new Map(((await createSupabaseAdminClient().from('tenants').select('id, service_last_seen_at')).data ?? []).map((t) => [t.id, t.service_last_seen_at]));
  const w7By = new Map(w7.map((t) => [t.id, t]));
  const rows = all.filter((t) => filter === 'all' || t.status === filter);

  return (
    <>
      <PageHeader
        title="Snacks"
        description="Chaque snack, ses chiffres et son état en direct."
        actions={
          <>
            <LiveRefresh seconds={20} />
            <Link href="/console/snacks/new" className={buttonClasses('primary', 'md')}>
              <Plus className="size-4" aria-hidden />
              Nouveau snack
            </Link>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filtrer par statut">
        {FILTERS.map(([key, label]) => (
          <Link key={key} href={key === 'all' ? '/console/snacks' : `/console/snacks?status=${key}`} role="tab" aria-selected={filter === key} className={`rounded-full border px-4 py-2 text-sm font-bold transition ${filter === key ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:border-ink/30'}`}>
            {label} <span className="opacity-70">{key === 'all' ? all.length : all.filter((t) => t.status === key).length}</span>
          </Link>
        ))}
      </div>
      <ul className="space-y-3 lg:hidden">
        {rows.length === 0 && <li className="rounded-card border border-line bg-surface p-5 text-sm text-muted">Aucun snack.</li>}
        {rows.map((t) => {
          const series = daily.get(t.id) ?? emptyDaily(14);
          const today = series[series.length - 1]!;
          const last = seen.get(t.id);
          return (
            <li key={t.id}>
              <Link href={`/console/snacks/${t.slug}`} className="block rounded-card border border-line bg-surface p-4 transition hover:border-ink/30">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 font-bold">
                    {t.name}
                    <span className="block text-xs font-normal text-muted">/{t.slug}{t.isDemo ? ' · démo' : ''} · {t.members} compte{t.members > 1 ? 's' : ''}</span>
                  </p>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
                    <TenantStatus status={t.status} />
                    {t.status === 'live' && !t.orderingEnabled && <Badge tone="warn">En pause</Badge>}
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  {(
                    [
                      ['Aujourd’hui', today.orders, today.revenue],
                      ['7 jours', w7By.get(t.id)?.orders ?? 0, w7By.get(t.id)?.revenue ?? 0],
                      ['30 jours', t.orders, t.revenue],
                    ] as const
                  ).map(([label, count, revenue]) => (
                    <div key={label} className="rounded-[10px] bg-bg px-1 py-2">
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-muted">{label}</dt>
                      <dd className="text-lg font-extrabold tabular-nums">{count}</dd>
                      <dd className="text-xs text-muted tabular-nums">{euro(revenue)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2.5 text-xs text-muted">
                  Écran : {t.status !== 'live' ? '—' : isRecent(last, SCREEN_SILENCE_MS) ? 'connecté' : last ? ago(last) : 'jamais ouvert'} · Dernière commande : {ago(t.lastOrderAt)}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
      <Card padded={false} className="hidden lg:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] [&_td]:px-3 [&_th]:px-3">
            <thead className="border-b border-line bg-bg/60">
              <tr>
                <Th>Snack</Th><Th>Statut</Th><Th>Écran de service</Th><Th className="text-right">Aujourd’hui</Th><Th className="text-right">7 jours</Th><Th className="text-right">30 jours</Th><Th>14 jours</Th><Th>Paiement en ligne</Th><Th>Dernière commande</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.length === 0 && <tr><Td className="text-muted">Aucun snack.</Td></tr>}
              {rows.map((t) => {
                const series = daily.get(t.id) ?? emptyDaily(14);
                const today = series[series.length - 1]!;
                const last = seen.get(t.id);
                const screenOk = isRecent(last, SCREEN_SILENCE_MS);
                return (
                  <tr key={t.id} className="relative cursor-pointer hover:bg-bg/60">
                    <Td>
                      <Link href={`/console/snacks/${t.slug}`} className="font-bold before:absolute before:inset-0 before:content-[''] hover:text-accent">{t.name}</Link>
                      <p className="text-xs text-muted">/{t.slug}{t.isDemo ? ' · démo' : ''} · {t.members} compte{t.members > 1 ? 's' : ''}</p>
                    </Td>
                    <Td><TenantStatus status={t.status} />{t.status === 'live' && !t.orderingEnabled && <Badge tone="warn" className="ml-1.5">En pause</Badge>}</Td>
                    <Td>{t.status !== 'live' ? <span className="text-muted">—</span> : screenOk ? <Badge tone="ok">Connecté</Badge> : <span className="text-sm text-muted" title="Dernier signe de vie">{last ? ago(last) : 'jamais ouvert'}</span>}</Td>
                    <Td className="whitespace-nowrap text-right tabular-nums"><strong>{today.orders}</strong> <span className="text-muted">· {euro(today.revenue)}</span></Td>
                    <Td className="whitespace-nowrap text-right tabular-nums">{w7By.get(t.id)?.orders ?? 0} <span className="text-muted">· {euro(w7By.get(t.id)?.revenue ?? 0)}</span></Td>
                    <Td className="whitespace-nowrap text-right tabular-nums">{t.orders} <span className="text-muted">· {euro(t.revenue)}</span></Td>
                    <Td><Spark values={series.map((d) => d.orders)} /></Td>
                    <Td>{t.payOnlineEnabled ? (t.chargesEnabled ? <Badge tone="ok">Prêt</Badge> : <Badge tone="warn">À configurer</Badge>) : <span className="text-muted">Non proposé</span>}</Td>
                    <Td className="text-muted">{ago(t.lastOrderAt)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
