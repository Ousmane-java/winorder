import { deltaPercent, type Report } from '@/lib/stats-report';
import { cn } from '@/lib/utils';
import { euro, ShareBar } from '@/components/admin/charts';
import { MoneyCards } from '@/components/admin/money-cards';
import { Card, Stat } from '@/components/admin/ui';

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

const tone = (v: number | null) => (v === null ? 'neutral' : v >= 0 ? 'up' : 'down');
const trend = (v: number | null, label: string) => (v === null ? undefined : `${v >= 0 ? '+' : ''}${v} % vs ${label}`);

/** Les chiffres clés, avec la comparaison équitable (même heure, mêmes jours). */
export function StatsHeadline({ report, previous, compareLabel }: { report: Report; previous: Report; compareLabel: string }) {
  const revenueDelta = deltaPercent(report.collected.cents, previous.collected.cents);
  const averageDelta = deltaPercent(report.collected.averageCents, previous.collected.averageCents);
  const prep = report.prep.averageMinutes;
  return (
    <div>
      <MoneyCards total={report.collected} online={report.byPayment.online} counter={report.byPayment.counter} trend={trend(revenueDelta, compareLabel)} tone={tone(revenueDelta)} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <Stat label="Panier moyen" value={euro(report.collected.averageCents)} hint={trend(averageDelta, compareLabel)} tone={tone(averageDelta)} />
        <Stat
          label="Temps moyen de préparation"
          value={prep === null ? '—' : `${Math.round(prep)} min`}
          hint={prep === null ? 'Pas encore de commande prête' : `Le plus long : ${report.prep.maxMinutes} min · ${plural(report.prep.samples, 'commande', 'commandes')}`}
        />
      </div>
    </div>
  );
}

/** Ce qui a été commandé mais n'est pas dans le chiffre d'affaires, avec la raison ; puis les remises. */
export function StatsGap({ report }: { report: Report }) {
  const { collected, gap, refunds, discounts } = report;
  const lines = [
    {
      label: 'Annulées',
      hint: refunds.orders > 0 ? `dont ${plural(refunds.orders, 'remboursée', 'remboursées')} (${euro(refunds.online.cents)} en ligne, ${euro(refunds.counter.cents)} à rendre au comptoir)` : undefined,
      ...gap.cancelled,
      tone: '',
    },
    { label: 'Expirées', hint: 'jamais réglées ou jamais récupérées', ...gap.expired, tone: '' },
    { label: 'En attente d’encaissement', hint: 'à encaisser au comptoir ou à payer en ligne', ...gap.pending, tone: '' },
    { label: 'À vérifier', hint: 'préparées mais jamais marquées payées', ...gap.anomalies, tone: 'text-danger' },
  ].filter((l) => l.orders > 0);
  if (lines.length === 0 && discounts.orders === 0) return null;
  return (
    <Card title="Annulations et remises" description="Seules les commandes payées et non annulées comptent dans le chiffre d’affaires.">
      {lines.length > 0 && (
        <ul className="divide-y divide-line rounded-[12px] border border-line">
          {lines.map((l) => (
            <li key={l.label} className="flex items-start justify-between gap-4 px-4 py-3 text-[15px]">
              <span className="min-w-0">
                <span className={cn('font-semibold', l.tone)}>{l.label}</span>
                {l.hint && <span className="block text-sm text-muted">{l.hint}</span>}
              </span>
              <span className="shrink-0 text-right tabular-nums">
                <span className="font-bold">{euro(l.cents)}</span>
                <span className="block text-sm text-muted">{plural(l.orders, 'commande', 'commandes')}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {discounts.orders > 0 && (
        <p className={cn('rounded-[12px] bg-ok-soft px-4 py-3 text-sm font-semibold text-ok', lines.length > 0 && 'mt-4')}>
          Remises accordées (codes promo) : {euro(discounts.cents)} sur {plural(discounts.orders, 'commande', 'commandes')} · avant remises, le total aurait été de {euro(collected.grossCents)}.
          {discounts.codes.length > 0 && <span className="block font-medium">{discounts.codes.map((c) => `${c.code} (${c.orders}× · −${euro(c.cents)})`).join(' · ')}</span>}
        </p>
      )}
    </Card>
  );
}

/** Le mois jour par jour : en ligne, au comptoir et total. */
export function StatsDayTable({ days }: { days: Report['days'] }) {
  const rows = days.filter((d) => d.orders > 0);
  if (rows.length === 0) return null;
  const cell = 'px-3 py-2.5 text-right tabular-nums sm:px-5';
  return (
    <Card title="Détail par jour" padded={false}>
      <div className="overflow-x-auto">
        <table className="w-full text-[15px]">
          <thead className="border-b border-line text-sm text-muted">
            <tr>
              <th className="px-3 py-2.5 text-left font-semibold sm:px-5">Jour</th>
              <th className={cn(cell, 'font-semibold max-sm:hidden')}>Commandes</th>
              <th className={cn(cell, 'font-semibold')}>En ligne</th>
              <th className={cn(cell, 'font-semibold')}>Comptoir</th>
              <th className={cn(cell, 'font-semibold')}>Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((d) => (
              <tr key={d.date}>
                <td className="whitespace-nowrap px-3 py-2.5 font-semibold sm:px-5">
                  {new Date(`${d.date}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}
                </td>
                <td className={cn(cell, 'max-sm:hidden')}>{d.orders}</td>
                <td className={cell}>{euro(d.onlineCents)}</td>
                <td className={cell}>{euro(d.counterCents)}</td>
                <td className={cn(cell, 'font-bold')}>{euro(d.collectedCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Répartitions : en ligne ou comptoir, sur place ou à emporter. */
export function StatsSplits({ report }: { report: Report }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="En ligne ou au comptoir" description="En ligne : vérifié par Stripe. Comptoir : encaissé par ton équipe.">
        <ShareBar
          items={[
            { label: `En ligne · ${plural(report.byPayment.online.orders, 'commande', 'commandes')}`, value: report.byPayment.online.cents, display: euro(report.byPayment.online.cents) },
            { label: `Au comptoir · ${plural(report.byPayment.counter.orders, 'commande', 'commandes')}`, value: report.byPayment.counter.cents, display: euro(report.byPayment.counter.cents) },
          ]}
        />
      </Card>
      <Card title="Sur place ou à emporter">
        <ShareBar
          items={[
            { label: `À emporter · ${plural(report.byMode.takeaway.orders, 'commande', 'commandes')}`, value: report.byMode.takeaway.cents, display: euro(report.byMode.takeaway.cents) },
            { label: `Sur place · ${plural(report.byMode.dine_in.orders, 'commande', 'commandes')}`, value: report.byMode.dine_in.cents, display: euro(report.byMode.dine_in.cents) },
          ]}
        />
      </Card>
    </div>
  );
}
