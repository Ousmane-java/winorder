import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, ClipboardList, MonitorSmartphone, PauseCircle } from 'lucide-react';
import { requireOperational } from '@/lib/auth';
import { loc } from '@/i18n/config';
import { deltaPercent, loadStats } from '@/lib/data/stats';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { buttonClasses } from '@/components/ui/button';
import { BarChart, euro } from '@/components/admin/charts';
import { Card, EmptyState, PageHeader, PageSkeleton, Stat } from '@/components/admin/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Vue d’ensemble' };

export default function OverviewPage(props: PageProps<'/admin/[tenant]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview params={props.params} />
    </Suspense>
  );
}

const WEEKDAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

async function Overview({ params }: Pick<PageProps<'/admin/[tenant]'>, 'params'>) {
  const { tenant: slug } = await params;
  const { tenant } = await requireOperational(slug, 'manager');
  const admin = createSupabaseAdminClient();

  const [stats, active, unavailable] = await Promise.all([
    loadStats(tenant.id, tenant.timezone, 7),
    admin.from('orders').select('status').eq('tenant_id', tenant.id).in('status', ['awaiting_payment', 'preparing', 'ready']),
    admin.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id).eq('is_available', false),
  ]);

  const today = stats.days[stats.days.length - 1]!;
  const yesterday = stats.days[stats.days.length - 2];
  const revenueDelta = yesterday ? deltaPercent(today.revenue, yesterday.revenue) : null;
  const ordersDelta = yesterday ? deltaPercent(today.orders, yesterday.orders) : null;
  const counts = { awaiting_payment: 0, preparing: 0, ready: 0 };
  for (const o of active.data ?? []) counts[o.status as keyof typeof counts]++;
  const todayAverage = today.orders > 0 ? Math.round(today.revenue / today.orders) : 0;

  const label = (d: { date: string }) => WEEKDAYS[new Date(`${d.date}T12:00:00Z`).getUTCDay()]!;
  const trend = (v: number | null) =>
    v === null ? undefined : `${v >= 0 ? '+' : ''}${v} % vs hier`;

  return (
    <>
      <PageHeader
        title="Vue d’ensemble"
        description="Les chiffres du jour et de la semaine, en un coup d’œil."
        actions={
          <>
            <Link href={`/admin/${slug}/service-report`} className={buttonClasses('secondary', 'md')}>
              <ClipboardList className="size-4" aria-hidden />
              Bilan du service
            </Link>
            <Link href={`/service/${slug}`} className={buttonClasses('primary', 'md')}>
              <MonitorSmartphone className="size-4" aria-hidden />
              Ouvrir l’écran de service
            </Link>
          </>
        }
      />

      {(tenant.status !== 'live' || !tenant.ordering_enabled || (unavailable.count ?? 0) > 0) && (
        <div className="mb-6 space-y-2">
          {tenant.status !== 'live' && (
            <p className="flex items-center gap-2.5 rounded-card border border-warn/30 bg-warn-soft px-4 py-3 text-sm font-semibold text-warn">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
              Le site est hors ligne : les clients ne peuvent pas commander.
            </p>
          )}
          {!tenant.ordering_enabled && (
            <p className="flex items-center gap-2.5 rounded-card border border-warn/30 bg-warn-soft px-4 py-3 text-sm font-semibold text-warn">
              <PauseCircle className="size-4 shrink-0" aria-hidden />
              <span>
                Les commandes en ligne sont en pause.{' '}
                {tenant.pause_message && typeof tenant.pause_message === 'object' && (tenant.pause_message as { fr?: string }).fr
                  ? 'Tes clients lisent : « ' + (tenant.pause_message as { fr?: string }).fr + ' »'
                  : 'Tes clients voient le texte par défaut.'}{' '}
                <Link href={`/service/${slug}`} className="underline underline-offset-4">Reprendre depuis l’écran de service</Link>
              </span>
            </p>
          )}
          {(unavailable.count ?? 0) > 0 && (
            <Link href={`/admin/${slug}/catalog`} className="flex items-center justify-between gap-2.5 rounded-card border border-line bg-surface px-4 py-3 text-sm font-semibold transition hover:border-ink/30">
              <span>{unavailable.count} produit{(unavailable.count ?? 0) > 1 ? 's' : ''} en rupture</span>
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Encaissé aujourd’hui" value={euro(today.revenue)} hint={trend(revenueDelta)} tone={revenueDelta === null ? 'neutral' : revenueDelta >= 0 ? 'up' : 'down'} />
        <Stat label="Commandes encaissées aujourd’hui" value={String(today.orders)} hint={trend(ordersDelta)} tone={ordersDelta === null ? 'neutral' : ordersDelta >= 0 ? 'up' : 'down'} />
        <Stat label="Panier moyen" value={euro(todayAverage)} hint={stats.totals.average ? `${euro(stats.totals.average)} sur 7 jours` : undefined} />
        <Link href={`/service/${slug}`} className="rounded-card border border-line bg-surface p-5 transition hover:border-ink/30">
          <p className="text-sm font-semibold text-muted">En cours maintenant</p>
          <div className="mt-2 flex items-baseline gap-4">
            <p className="text-3xl font-extrabold tabular-nums text-warn">{counts.awaiting_payment}</p>
            <p className="text-3xl font-extrabold tabular-nums text-accent">{counts.preparing}</p>
            <p className="text-3xl font-extrabold tabular-nums text-ok">{counts.ready}</p>
          </div>
          <p className="mt-1.5 text-xs font-semibold text-muted">à encaisser · en préparation · prêtes</p>
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card title="Encaissé, 7 derniers jours" description={`Total : ${euro(stats.totals.revenue)} · ${stats.totals.orders} commande${stats.totals.orders > 1 ? 's' : ''}`}>
          <BarChart
            data={stats.days.map((d) => ({ label: label(d), value: d.revenue, sub: new Date(`${d.date}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) }))}
            format={(v) => euro(v)}
            highlight="last"
          />
        </Card>
        <Card title="Produits les plus vendus" description="Sur 7 jours" padded={false}>
          {stats.top.length === 0 ? (
            <div className="p-5">
              <EmptyState title="Pas encore de ventes" text="Les produits les plus commandés apparaîtront ici." />
            </div>
          ) : (
            <ol className="divide-y divide-line">
              {stats.top.slice(0, 6).map((p, i) => (
                <li key={i} className="flex items-center gap-3 px-5 py-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink/[0.07] text-xs font-extrabold">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{loc(p.name, 'fr')}</span>
                  <span className="text-sm tabular-nums text-muted">{p.quantity}×</span>
                  <span className="w-20 text-right text-sm font-bold tabular-nums">{euro(p.revenue)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </>
  );
}
