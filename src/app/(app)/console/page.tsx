import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { loadAlerts, loadLiveOrders, loadOverview, loadTenantDaily, emptyDaily } from '@/lib/data/platform';
import { BarChart, euro } from '@/components/admin/charts';
import { Card, PageHeader, PageSkeleton, Stat } from '@/components/admin/ui';
import { LiveRefresh } from '@/components/console/live';
import { AlertList, ORDER_STATUS, Spark, TenantStatus, Td, Th, ago } from '@/components/console/ui';
import { Badge } from '@/components/ui/field';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Vue d’ensemble' };

export default function ConsoleHome() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview />
    </Suspense>
  );
}

const delta = (cur: number, prev: number) => (prev === 0 ? (cur > 0 ? 'nouveau' : '—') : `${cur >= prev ? '+' : ''}${Math.round(((cur - prev) / prev) * 100)} % vs 30 j précédents`);

async function Overview() {
  await connection();
  const [o, alerts, live, daily] = await Promise.all([loadOverview(), loadAlerts(), loadLiveOrders(12), loadTenantDaily(14)]);
  const critical = alerts.filter((a) => a.severity === 'critical').length;
  const real = o.tenants.filter((t) => t.status !== 'draft' || t.orders > 0);
  const onlineShare = o.d30.revenue > 0 ? Math.round((o.d30.online / o.d30.revenue) * 100) : 0;

  return (
    <>
      <PageHeader
        title="Tour de contrôle"
        description="Tout ce qui se passe sur la plateforme, en direct."
        actions={
          <>
            <LiveRefresh seconds={15} />
          </>
        }
      />

      <section aria-label="Problèmes en direct" className="mb-8">
        <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
          Problèmes en direct
          {alerts.length > 0 && <Badge tone={critical > 0 ? 'danger' : 'warn'}>{alerts.length}</Badge>}
        </h2>
        <AlertList alerts={alerts.slice(0, 8)} />
        {alerts.length > 8 && <p className="mt-2 text-sm text-muted">… et {alerts.length - 8} autre(s) point(s) de moindre importance.</p>}
      </section>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Aujourd’hui" value={euro(o.today.revenue)} hint={`${o.today.orders} commande${o.today.orders > 1 ? 's' : ''}`} />
        <Stat label="30 derniers jours" value={euro(o.d30.revenue)} hint={delta(o.d30.revenue, o.prev30.revenue)} tone={o.d30.revenue >= o.prev30.revenue ? 'up' : 'down'} />
        <Stat label="Commandes (30 j)" value={String(o.d30.orders)} hint={delta(o.d30.orders, o.prev30.orders)} tone={o.d30.orders >= o.prev30.orders ? 'up' : 'down'} />
        <Stat label="Part payée en ligne" value={`${onlineShare} %`} hint={`${euro(o.d30.online)} en ligne`} />
        <Stat label="Commission estimée (30 j)" value={euro(o.d30.fees)} hint="sur les paiements en ligne" />
        <Stat label="Snacks en ligne" value={`${o.tenantsByStatus.live ?? 0}`} hint={`${o.tenantsByStatus.pending_review ?? 0} à valider · ${o.tenantsByStatus.draft ?? 0} brouillon(s)`} />
        <Stat label="Paiements en ligne en attente" value={String(o.openOnlineUnpaid)} hint="commandes non réglées en ce moment" />
        <Stat label="Demandes de démo à traiter" value={String(o.newLeads)} hint={o.newLeads > 0 ? 'réponse promise sous 24 h' : 'tout est traité'} tone={o.newLeads > 0 ? 'down' : 'neutral'} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Chiffre d’affaires, 30 jours" description="Toutes les boutiques, commandes payées.">
          <BarChart data={o.series.map((d) => ({ label: d.date.slice(8), value: d.revenue, sub: d.date.slice(5).replace('-', '/') }))} format={euro} highlight="last" />
        </Card>
        <Card title="Les plus actifs (30 jours)">
          {o.top.length === 0 ? (
            <p className="text-sm text-muted">Pas encore de commandes payées.</p>
          ) : (
            <ol className="space-y-3">
              {o.top.map((t, i) => (
                <li key={t.id} className="flex items-center gap-3">
                  <span className="grid size-7 place-items-center rounded-full bg-ink/[0.07] text-xs font-extrabold">{i + 1}</span>
                  <Link href={`/console/snacks/${t.slug}`} className="min-w-0 flex-1 truncate font-semibold hover:text-accent">{t.name}</Link>
                  <span className="text-sm font-bold tabular-nums">{euro(t.revenue)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card title="Snack par snack, aujourd’hui" description="Commandes des 14 derniers jours, la dernière barre est aujourd’hui." className="mt-6" padded={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-line bg-bg/60">
              <tr><Th>Snack</Th><Th>Statut</Th><Th className="text-right">Aujourd’hui</Th><Th>14 jours</Th><Th>Dernière commande</Th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {real.length === 0 && <tr><Td className="text-muted">Aucun snack pour l’instant.</Td></tr>}
              {real.map((t) => {
                const series = daily.get(t.id) ?? emptyDaily(14);
                const today = series[series.length - 1]!;
                return (
                  <tr key={t.id} className="hover:bg-bg/60">
                    <Td><Link href={`/console/snacks/${t.slug}`} className="font-bold hover:text-accent">{t.name}</Link></Td>
                    <Td><TenantStatus status={t.status} /></Td>
                    <Td className="text-right tabular-nums"><strong>{today.orders}</strong> <span className="text-muted">· {euro(today.revenue)}</span></Td>
                    <Td><Spark values={series.map((d) => d.orders)} /></Td>
                    <Td className="text-muted">{ago(t.lastOrderAt)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Dernières commandes, toute la plateforme" actions={<Link href="/console/orders" className="text-sm font-bold text-accent hover:underline">Tout voir</Link>} className="mt-6" padded={false}>
        <ul className="divide-y divide-line">
          {live.length === 0 && <li className="p-5 text-sm text-muted">Aucune commande.</li>}
          {live.map((l) => {
            const s = ORDER_STATUS[l.status] ?? { label: l.status, tone: 'neutral' as const };
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-[14.5px]">
                <span className="w-14 font-bold tabular-nums">#{l.number}</span>
                <span className="min-w-0 flex-1 truncate"><strong>{l.customer}</strong> <span className="text-muted">· {l.tenantName}</span></span>
                <Badge tone={l.method === 'online' ? 'accent' : 'neutral'}>{l.method === 'online' ? 'En ligne' : 'Comptoir'}</Badge>
                <Badge tone={s.tone}>{s.label}</Badge>
                <span className="w-20 text-right font-semibold tabular-nums">{euro(l.totalCents)}</span>
                <span className="w-24 text-right text-xs text-muted">{ago(l.createdAt)}</span>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
