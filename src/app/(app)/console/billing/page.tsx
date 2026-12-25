import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { loadBillingOverview } from '@/lib/data/platform';
import { Badge } from '@/components/ui/field';
import { Card, PageHeader, PageSkeleton, Stat } from '@/components/admin/ui';
import { BillingActions, QuickStatus } from '@/components/console/billing-ui';
import { LiveRefresh } from '@/components/console/live';
import { ago, eur } from '@/components/console/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Facturation' };

export default function BillingPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Billing />
    </Suspense>
  );
}

const STATUS = { trial: ['Essai', 'accent'], active: ['À jour', 'ok'], past_due: ['Impayé', 'danger'], cancelled: ['Résilié', 'neutral'], none: ['Non renseigné', 'neutral'] } as const;
const KIND: Record<string, string> = { setup: 'Mise en place', subscription: 'Abonnement', marketing: 'Marketing', other: 'Autre' };
const METHOD: Record<string, string> = { transfer: 'Virement', card: 'Carte', cash: 'Espèces', other: 'Autre' };

async function Billing() {
  await connection();
  const o = await loadBillingOverview();
  const order = { overdue: 0, due_soon: 1, ok: 2, none: 3 } as const;
  const lines = [...o.lines].sort((a, b) => order[a.dueState] - order[b.dueState] || (a.daysToDue ?? 999) - (b.daysToDue ?? 999));
  return (
    <>
      <PageHeader title="Facturation et échéances" description="Ce que chaque snack te doit, ce qu’il a payé, et qui relancer." actions={<LiveRefresh seconds={60} />} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Revenu mensuel récurrent" value={eur(o.mrrCents)} hint="abonnements + marketing des snacks actifs" />
        <Stat label="Encaissé ce mois" value={eur(o.collectedMonthCents)} />
        <Stat label="En retard" value={eur(o.overdueCents)} hint={o.overdueCents > 0 ? 'à relancer' : 'rien en retard'} tone={o.overdueCents > 0 ? 'down' : 'up'} />
        <Stat label="À venir (30 jours)" value={eur(o.upcoming30Cents)} />
      </div>

      <Card title="Échéances par snack" description="Les retards et les échéances proches d’abord." className="mt-6" padded={false}>
        <ul className="divide-y divide-line">
          {lines.length === 0 && <li className="p-5 text-sm text-muted">Aucun snack.</li>}
          {lines.map((l) => {
            const [label, tone] = STATUS[l.status];
            return (
              <li key={l.tenantId} className="space-y-3 px-5 py-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <Link href={`/console/snacks/${l.slug}`} className="font-bold hover:text-accent">{l.name}</Link>
                    <p className="text-xs text-muted">{l.plan ?? 'Formule non renseignée'} · {eur(l.monthlyCents)}/mois{l.marketingCents > 0 ? ` + ${eur(l.marketingCents)} marketing` : ''}</p>
                  </div>
                  <Badge tone={tone}>{label}</Badge>
                  <div className="w-52 text-sm">
                    {l.nextBillingAt ? (
                      <span className={l.dueState === 'overdue' ? 'font-bold text-danger' : l.dueState === 'due_soon' ? 'font-bold text-warn' : 'text-muted'}>
                        {l.dueState === 'overdue' ? `En retard de ${-(l.daysToDue ?? 0)} j` : l.daysToDue === 0 ? 'Aujourd’hui' : `Dans ${l.daysToDue} j`} · {eur(l.dueCents)}
                        <span className="block text-xs font-normal text-muted">échéance {new Date(l.nextBillingAt).toLocaleDateString('fr-FR')}</span>
                      </span>
                    ) : <span className="text-muted">Aucune échéance</span>}
                    {l.lastReminderAt && <span className="block text-xs text-muted">dernier rappel {ago(l.lastReminderAt)}</span>}
                  </div>
                  <QuickStatus slug={l.slug} status={l.status} />
                </div>
                <BillingActions line={l} />
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Historique des encaissements" className="mt-6" padded={false}>
        <ul className="divide-y divide-line">
          {o.payments.length === 0 && <li className="p-5 text-sm text-muted">Aucun paiement enregistré.</li>}
          {o.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-[14.5px]">
              <span className="min-w-0 flex-1 truncate font-semibold">{p.tenantName} <span className="font-normal text-muted">· {KIND[p.kind] ?? p.kind}</span></span>
              <span className="text-muted">échéance {new Date(p.dueDate).toLocaleDateString('fr-FR')}</span>
              <span className="text-muted">{p.method ? METHOD[p.method] : ''}</span>
              <strong className="w-24 text-right tabular-nums">{eur(p.amountCents)}</strong>
              <span className="w-24 text-right text-xs text-muted">{ago(p.paidAt)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
