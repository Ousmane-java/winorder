import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Download, ReceiptText } from 'lucide-react';
import { requireAccess } from '@/lib/auth';
import { loadServiceReport } from '@/lib/data/service-report';
import { monthLabel } from '@/lib/stats-report';
import { buttonClasses } from '@/components/ui/button';
import { BarChart, euro } from '@/components/admin/charts';
import { StatsPeriodBar } from '@/components/admin/stats-period-bar';
import { StatsDayTable, StatsGap, StatsHeadline, StatsSplits } from '@/components/admin/stats-summary';
import { StatsProducts } from '@/components/admin/stats-products';
import { FiguresTabs } from '@/components/admin/figures-tabs';
import { Card, EmptyState, PageHeader, PageSkeleton } from '@/components/admin/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Mes chiffres' };

export default function ServiceReportPage(props: PageProps<'/admin/[tenant]/service-report'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ServiceReport params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

function dayTitle(ymd: string) {
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

async function ServiceReport({ params, searchParams }: Pick<PageProps<'/admin/[tenant]/service-report'>, 'params' | 'searchParams'>) {
  const { tenant: slug } = await params;
  const sp = await searchParams;
  const { tenant, role } = await requireAccess(slug, 'manager');
  const operator = role === 'operator';
  const pageTitle = operator ? 'Les chiffres' : 'Mes chiffres';
  const input = { p: one(sp.p), date: one(sp.date), month: one(sp.month) };
  const data = await loadServiceReport(tenant, input);
  const { report, previous, period, choice, today, comparison } = data;

  const base = `/admin/${slug}/service-report`;
  const qs = new URLSearchParams();
  if (choice === 'date' || choice === 'yesterday') qs.set('date', period.from);
  else if (choice === 'pick-month') qs.set('month', period.from.slice(0, 7));
  else if (choice === 'month') qs.set('p', 'month');
  const exportHref = `${base}/export${qs.toString() ? '?' + qs.toString() : ''}`;
  const ordersHref = `/admin/${slug}/orders?from=${period.from}&to=${period.to}`;

  const title = period.kind === 'month' ? monthLabel(period.from.slice(0, 7)) : dayTitle(period.from);
  const visibleDays = report.days.filter((d) => d.date <= today);
  const openHours = report.hours.filter((h) => h.orders > 0);
  const firstHour = openHours.length ? Math.max(0, openHours[0]!.hour - 1) : 10;
  const lastHour = openHours.length ? Math.min(23, openHours[openHours.length - 1]!.hour + 1) : 22;
  const hours = report.hours.filter((h) => h.hour >= firstHour && h.hour <= lastHour);

  return (
    <>
      <PageHeader
        title={pageTitle}
        description={title.charAt(0).toUpperCase() + title.slice(1)}
        actions={
          <>
            <Link href={ordersHref} className={buttonClasses('secondary', 'md')}>
              <ReceiptText className="size-4" aria-hidden />
              Voir les commandes
            </Link>
            <a href={exportHref} className={buttonClasses('secondary', 'md')}>
              <Download className="size-4" aria-hidden />
              Export comptable (CSV)
            </a>
          </>
        }
      />
      <FiguresTabs slug={slug} current="day" />

      <StatsPeriodBar basePath={base} choice={choice} today={today} selectedDate={choice === 'date' ? period.from : null} selectedMonth={choice === 'pick-month' ? period.from.slice(0, 7) : null} />

      {report.ordered.orders === 0 ? (
        <EmptyState
          title={period.kind === 'month' ? 'Aucune commande ce mois-ci' : 'Aucune commande ce jour-là'}
          text="Dès qu’une commande sera passée, le bilan se remplira tout seul."
        />
      ) : (
        <div className="space-y-6">
          <StatsHeadline report={report} previous={previous} compareLabel={comparison.label} />
          <StatsGap report={report} />

          {period.kind === 'month' && (
            <Card title="Chiffre d’affaires jour par jour" description={`Total : ${euro(report.collected.cents)} · ${report.collected.orders} commande${report.collected.orders > 1 ? 's' : ''}`}>
              <BarChart
                data={visibleDays.map((d) => ({ label: String(Number(d.date.slice(8))), value: d.collectedCents, sub: `${Number(d.date.slice(8))}/${d.date.slice(5, 7)}` }))}
                format={(v) => euro(v)}
                highlight="max"
              />
            </Card>
          )}
          {period.kind === 'month' && <StatsDayTable days={visibleDays} />}

          <Card title="Heures de pointe" description="Nombre de commandes encaissées selon l’heure où elles ont été passées">
            <BarChart data={hours.map((h) => ({ label: h.hour + 'h', value: h.orders, sub: h.hour + 'h' }))} format={(v) => v + ' commande' + (v > 1 ? 's' : '')} height={150} />
          </Card>

          <StatsSplits report={report} />
          <StatsProducts report={report} />

          <p className="text-sm text-muted">
            La journée va de minuit à minuit, à l’heure du snack. Comparaison avec {comparison.label}.{' '}
            <Link href={ordersHref} className="font-semibold text-accent underline underline-offset-4">Voir les {report.ordered.orders} commandes de cette période</Link>
            {' '}: leur total encaissé est exactement celui de cette page.
          </p>
        </div>
      )}
    </>
  );
}
