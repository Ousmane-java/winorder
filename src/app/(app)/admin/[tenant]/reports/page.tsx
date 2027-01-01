import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { requireAccess } from '@/lib/auth';
import { loc } from '@/i18n/config';
import { deltaPercent, loadStats } from '@/lib/data/stats';
import { cn } from '@/lib/utils';
import { buttonClasses } from '@/components/ui/button';
import { BarChart, ShareBar, euro } from '@/components/admin/charts';
import { MoneyCards } from '@/components/admin/money-cards';
import { FiguresTabs } from '@/components/admin/figures-tabs';
import { Card, EmptyState, PageHeader, PageSkeleton, Stat, Table, td, th } from '@/components/admin/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Mes chiffres' };

const RANGES = [7, 30, 90] as const;

export default function ReportsPage(props: PageProps<'/admin/[tenant]/reports'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reports params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

const trend = (v: number | null) => (v === null ? undefined : (v >= 0 ? '+' : '') + v + ' % vs période précédente');
const tone = (v: number | null) => (v === null ? 'neutral' : v >= 0 ? 'up' : 'down');

async function Reports({ params, searchParams }: Pick<PageProps<'/admin/[tenant]/reports'>, 'params' | 'searchParams'>) {
  const { tenant: slug } = await params;
  const sp = await searchParams;
  const requested = Number(Array.isArray(sp.days) ? sp.days[0] : sp.days);
  const days = (RANGES as readonly number[]).includes(requested) ? requested : 30;
  const { tenant, role } = await requireAccess(slug, 'manager');
  const operator = role === 'operator';
  const pageTitle = operator ? 'Les chiffres' : 'Mes chiffres';
  const stats = await loadStats(tenant.id, tenant.timezone, days);

  const revenueDelta = deltaPercent(stats.totals.revenue, stats.previous.revenue);
  const openHours = stats.hours.filter((h) => h.orders > 0);
  const firstHour = openHours.length ? Math.max(0, openHours[0]!.hour - 1) : 10;
  const lastHour = openHours.length ? Math.min(23, openHours[openHours.length - 1]!.hour + 1) : 22;
  const hours = stats.hours.filter((h) => h.hour >= firstHour && h.hour <= lastHour);

  const fmtDay = (date: string) => new Date(date + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const maxTop = Math.max(1, ...stats.top.map((p) => p.revenue));

  return (
    <>
      <PageHeader
        title={pageTitle}
        description={`Du ${fmtDay(stats.from)} au ${fmtDay(stats.to).replace(/\.$/, '')}.`}
        actions={
          <>
            <div className="flex rounded-full border border-line bg-surface p-1" role="group" aria-label="Période">
              {RANGES.map((r) => (
                <Link
                  key={r}
                  href={'/admin/' + slug + '/reports?days=' + r}
                  aria-current={r === days ? 'true' : undefined}
                  className={cn('rounded-full px-4 py-2 text-sm font-bold transition', r === days ? 'bg-ink text-bg' : 'text-muted hover:text-ink')}
                >
                  {r} jours
                </Link>
              ))}
            </div>
            <a href={'/admin/' + slug + '/reports/export?days=' + days} className={buttonClasses('secondary', 'md')}>
              <Download className="size-4" aria-hidden />
              Exporter en CSV
            </a>
          </>
        }
      />
      <FiguresTabs slug={slug} current="trend" />

      <div className="mb-6">
        <MoneyCards
          total={{ orders: stats.totals.orders, cents: stats.totals.revenue }}
          online={{ orders: stats.byPayment.online.orders, cents: stats.byPayment.online.revenue }}
          counter={{ orders: stats.byPayment.counter.orders, cents: stats.byPayment.counter.revenue }}
          trend={trend(revenueDelta)}
          tone={tone(revenueDelta)}
          extra={<Stat label="Panier moyen" value={euro(stats.totals.average)} hint={stats.totals.orders ? 'sur ' + days + ' jours' : undefined} />}
        />
      </div>

      {stats.totals.orders === 0 ? (
        <EmptyState title="Pas encore de données" text="Les tendances se remplissent dès que des commandes sont payées." />
      ) : (
        <div className="space-y-6">
          <Card title="Chiffre d’affaires par jour">
            <BarChart
              data={stats.days.map((d) => ({ label: new Date(d.date + 'T12:00:00Z').getUTCDate().toString(), value: d.revenue, sub: fmtDay(d.date) }))}
              format={(v) => euro(v)}
              highlight="max"
            />
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Affluence par heure" description="Nombre de commandes selon l’heure de la journée">
              <BarChart data={hours.map((h) => ({ label: h.hour + 'h', value: h.orders, sub: h.hour + 'h' }))} format={(v) => v + ' commande' + (v > 1 ? 's' : '')} height={150} />
            </Card>
            <div className="space-y-6">
              <Card title="Sur place ou à emporter">
                <ShareBar
                  items={[
                    { label: 'À emporter', value: stats.byMode.takeaway.revenue, display: euro(stats.byMode.takeaway.revenue) },
                    { label: 'Sur place', value: stats.byMode.dine_in.revenue, display: euro(stats.byMode.dine_in.revenue) },
                  ]}
                />
              </Card>
              <Card title="Mode de paiement">
                <ShareBar
                  items={[
                    { label: 'Au comptoir', value: stats.byPayment.counter.revenue, display: euro(stats.byPayment.counter.revenue) },
                    { label: 'En ligne', value: stats.byPayment.online.revenue, display: euro(stats.byPayment.online.revenue) },
                  ]}
                />
              </Card>
            </div>
          </div>

          <Card title="Produits les plus vendus" padded={false}>
            <Table>
              <thead>
                <tr>
                  <th className={th}>Produit</th>
                  <th className={cn(th, 'text-right')}>Quantité</th>
                  <th className={cn(th, 'text-right')}>Ventes</th>
                  <th className={cn(th, 'w-48 max-sm:hidden')}>Part</th>
                </tr>
              </thead>
              <tbody>
                {stats.top.map((p, i) => (
                  <tr key={i}>
                    <td className={cn(td, 'font-semibold')}>{loc(p.name, 'fr')}</td>
                    <td className={cn(td, 'text-right tabular-nums')}>{p.quantity}</td>
                    <td className={cn(td, 'text-right font-bold tabular-nums')}>{euro(p.revenue)}</td>
                    <td className={cn(td, 'max-sm:hidden')}>
                      <div className="h-2 rounded-full bg-ink/[0.07]">
                        <div className="h-2 rounded-full bg-accent" style={{ width: Math.round((p.revenue / maxTop) * 100) + '%' }} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </div>
      )}
    </>
  );
}
