import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, PauseCircle } from 'lucide-react';
import { requireAccess } from '@/lib/auth';
import { loc } from '@/i18n/config';
import { deltaPercent, loadStats } from '@/lib/data/stats';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { BarChart, euro } from '@/components/admin/charts';
import { MoneyCards } from '@/components/admin/money-cards';
import { OperatorOverview } from '@/components/admin/operator-overview';
import { MfaBanner } from '@/components/security/mfa-banner';
import { Card, EmptyState, PageHeader, PageSkeleton, Stat } from '@/components/admin/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Accueil' };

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
  const { tenant, role } = await requireAccess(slug, 'manager');
  // Winorder voit l’état et les réglages du snack, jamais ses commandes ni ses ventes
  if (role === 'operator') return <OperatorOverview tenant={tenant} />;
  const admin = createSupabaseAdminClient();

  const [stats, active, unavailable] = await Promise.all([
    loadStats(tenant.id, tenant.timezone, 7),
    admin.from('orders').select('status').eq('tenant_id', tenant.id).in('status', ['awaiting_payment', 'preparing', 'ready']),
    admin.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id).eq('is_available', false),
  ]);

  const today = stats.days[stats.days.length - 1]!;
  const yesterday = stats.days[stats.days.length - 2];
  const revenueDelta = yesterday ? deltaPercent(today.revenue, yesterday.revenue) : null;
  const counts = { awaiting_payment: 0, preparing: 0, ready: 0 };
  for (const o of active.data ?? []) counts[o.status as keyof typeof counts]++;
  const todayAverage = today.orders > 0 ? Math.round(today.revenue / today.orders) : 0;

  const label = (d: { date: string }) => WEEKDAYS[new Date(`${d.date}T12:00:00Z`).getUTCDay()]!;
  const trend = (v: number | null) =>
    v === null ? undefined : `${v >= 0 ? '+' : ''}${v} % vs hier`;

  return (
    <>
      <MfaBanner role={role} slug={slug} />
      <PageHeader title="Accueil" />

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

      <Link href={`/service/${slug}`} className="mb-4 block rounded-card border border-line bg-surface p-4 transition hover:border-ink/30">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-muted">En cours maintenant</p>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-extrabold text-accent-fg">
            Lancer le service
            <ArrowRight className="size-4" aria-hidden />
          </span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-3 text-center">
          {(
            [
              [counts.awaiting_payment, 'À encaisser', 'bg-warn-soft text-warn'],
              [counts.preparing, 'En préparation', 'bg-accent-soft text-accent'],
              [counts.ready, 'Prêtes', 'bg-ok-soft text-ok'],
            ] as const
          ).map(([n, text, tone]) => (
            <div key={text} className={`rounded-card px-1 py-2.5 ${tone}`}>
              <p className="text-3xl font-extrabold leading-none tabular-nums">{n}</p>
              <p className="mt-1 text-xs font-bold leading-tight">{text}</p>
            </div>
          ))}
        </div>
      </Link>

      <h2 className="mb-2 mt-6 text-lg font-extrabold">Aujourd’hui</h2>
      <div className="mb-6">
        <MoneyCards
          total={{ orders: today.orders, cents: today.revenue }}
          online={{ orders: stats.today.online.orders, cents: stats.today.online.revenue }}
          counter={{ orders: stats.today.counter.orders, cents: stats.today.counter.revenue }}
          trend={trend(revenueDelta)}
          tone={revenueDelta === null ? 'neutral' : revenueDelta >= 0 ? 'up' : 'down'}
          extra={<Stat label="Panier moyen" value={euro(todayAverage)} hint={stats.totals.average ? `${euro(stats.totals.average)} sur 7 jours` : undefined} />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card title="Chiffre d’affaires, 7 derniers jours" description={`Total : ${euro(stats.totals.revenue)} · ${stats.totals.orders} commande${stats.totals.orders > 1 ? 's' : ''} · en ligne ${euro(stats.byPayment.online.revenue)} · au comptoir ${euro(stats.byPayment.counter.revenue)}`}>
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
