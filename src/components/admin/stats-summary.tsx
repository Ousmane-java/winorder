import { deltaPercent, type Report } from '@/lib/stats-report';
import { cn } from '@/lib/utils';
import { euro, ShareBar } from '@/components/admin/charts';
import { Card, Stat } from '@/components/admin/ui';

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

const tone = (v: number | null) => (v === null ? 'neutral' : v >= 0 ? 'up' : 'down');
const trend = (v: number | null, label: string) => (v === null ? undefined : `${v >= 0 ? '+' : ''}${v} % vs ${label}`);

/** Les quatre chiffres clés, avec la comparaison équitable (même heure, mêmes jours). */
export function StatsHeadline({ report, previous, compareLabel }: { report: Report; previous: Report; compareLabel: string }) {
  const revenueDelta = deltaPercent(report.collected.cents, previous.collected.cents);
  const ordersDelta = deltaPercent(report.collected.orders, previous.collected.orders);
  const averageDelta = deltaPercent(report.collected.averageCents, previous.collected.averageCents);
  const prep = report.prep.averageMinutes;
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <Stat label="Encaissé" value={euro(report.collected.cents)} hint={trend(revenueDelta, compareLabel)} tone={tone(revenueDelta)} />
      <Stat label="Commandes encaissées" value={String(report.collected.orders)} hint={trend(ordersDelta, compareLabel)} tone={tone(ordersDelta)} />
      <Stat label="Panier moyen" value={euro(report.collected.averageCents)} hint={trend(averageDelta, compareLabel)} tone={tone(averageDelta)} />
      <Stat
        label="Temps moyen de préparation"
        value={prep === null ? '—' : `${Math.round(prep)} min`}
        hint={prep === null ? 'Pas encore de commande prête' : `Le plus long : ${report.prep.maxMinutes} min · ${plural(report.prep.samples, 'commande', 'commandes')}`}
      />
    </div>
  );
}

/** Commandé → encaissé : l'écart est toujours expliqué, jusqu'au dernier centime. */
export function StatsGap({ report }: { report: Report }) {
  const { ordered, collected, gap, refunds, discounts } = report;
  const lines: { label: string; hint?: string; orders: number; cents: number; tone?: string }[] = [
    {
      label: 'Annulées',
      hint: refunds.orders > 0 ? `dont ${plural(refunds.orders, 'remboursée', 'remboursées')} (${euro(refunds.online.cents)} en ligne, ${euro(refunds.counter.cents)} à rendre au comptoir)` : undefined,
      orders: gap.cancelled.orders,
      cents: gap.cancelled.cents,
    },
    { label: 'Expirées (jamais réglées ou jamais récupérées)', orders: gap.expired.orders, cents: gap.expired.cents },
    { label: 'En attente d’encaissement', hint: 'à encaisser ou à payer en ligne, pas encore comptées', orders: gap.pending.orders, cents: gap.pending.cents },
    ...(gap.anomalies.orders > 0
      ? [{ label: 'À vérifier', hint: 'préparées mais jamais marquées payées', orders: gap.anomalies.orders, cents: gap.anomalies.cents, tone: 'text-danger' }]
      : []),
  ];
  return (
    <Card title="Commandé et encaissé" description="Seules les commandes payées et non annulées sont encaissées. Le paiement en ligne est vérifié par Stripe ; le comptoir est déclaré par ton équipe avec le bouton « Encaisser ».">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-[12px] bg-bg p-4">
          <p className="text-sm font-semibold text-muted">Commandé</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{euro(ordered.cents)}</p>
          <p className="text-sm text-muted">{plural(ordered.orders, 'commande passée', 'commandes passées')}</p>
        </div>
        <div className="rounded-[12px] bg-bg p-4">
          <p className="text-sm font-semibold text-muted">Écart</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-warn">−{euro(gap.cents)}</p>
          <p className="text-sm text-muted">expliqué ci-dessous</p>
        </div>
        <div className="rounded-[12px] bg-accent-soft p-4">
          <p className="text-sm font-semibold text-accent">Encaissé</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-accent">{euro(collected.cents)}</p>
          <p className="text-sm text-accent/80">{plural(collected.orders, 'commande', 'commandes')}</p>
        </div>
      </div>

      <ul className="mt-4 divide-y divide-line rounded-[12px] border border-line">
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

      {discounts.orders > 0 && (
        <p className="mt-4 rounded-[12px] bg-ok-soft px-4 py-3 text-sm font-semibold text-ok">
          Remises accordées (codes promo) : {euro(discounts.cents)} sur {plural(discounts.orders, 'commande', 'commandes')} · avant remises, ces commandes auraient rapporté {euro(collected.grossCents)}.
          {discounts.codes.length > 0 && <span className="block font-medium">{discounts.codes.map((c) => `${c.code} (${c.orders}× · −${euro(c.cents)})`).join(' · ')}</span>}
        </p>
      )}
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
