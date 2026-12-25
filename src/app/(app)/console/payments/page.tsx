import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, TestTube2 } from 'lucide-react';
import { loadAudit, loadRefunds, loadTenantSummaries } from '@/lib/data/platform';
import { paymentsMode } from '@/lib/payments/config';
import { euro } from '@/components/admin/charts';
import { Card, PageHeader, PageSkeleton, Stat } from '@/components/admin/ui';
import { Td, Th, TenantStatus, ago } from '@/components/console/ui';
import { Badge } from '@/components/ui/field';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Paiements' };

export default function PaymentsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Payments />
    </Suspense>
  );
}

async function Payments() {
  await connection();
  const [tenants, refunds, hooks, failed] = await Promise.all([loadTenantSummaries(), loadRefunds(30), loadAudit({ prefix: 'stripe.webhook', limit: 8 }), loadAudit({ prefix: 'order.refund_failed', limit: 10 })]);
  const mode = paymentsMode();
  const rows = tenants.filter((t) => !t.isDemo || t.onlineOrders > 0);
  const total = rows.reduce((n, t) => ({ online: n.online + t.onlineRevenue, fees: n.fees + t.feeCents, counter: n.counter + t.counterRevenue }), { online: 0, fees: 0, counter: 0 });
  return (
    <>
      <PageHeader title="Paiements" description="Encaissements en ligne, comptes Stripe, commissions et remboursements (30 jours)." />
      {mode !== 'stripe' && (
        <p className="mb-6 flex items-start gap-3 rounded-card border border-warn/40 bg-warn-soft px-4 py-3.5 text-[15px] font-semibold text-warn">
          {mode === 'demo' ? <TestTube2 className="mt-0.5 size-5 shrink-0" aria-hidden /> : <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />}
          {mode === 'demo' ? 'Serveur en mode démonstration : fausse carte, aucun vrai débit.' : 'Le paiement en ligne n’est pas configuré sur ce serveur.'}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
        <Stat label="Encaissé en ligne" value={euro(total.online)} hint="30 derniers jours" />
        <Stat label="Encaissé au comptoir" value={euro(total.counter)} hint="30 derniers jours" />
        <Stat label="Commission estimée" value={euro(total.fees)} hint="taux de chaque snack × paiements en ligne" />
      </div>

      <Card title="Snack par snack" className="mt-6" padded={false}>
        <ul className="divide-y divide-line lg:hidden">
          {rows.length === 0 && <li className="p-5 text-sm text-muted">Aucun snack.</li>}
          {rows.map((t) => (
            <li key={t.id} className="px-4 py-3.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 font-bold">{t.name}</p>
                <Link href={`/admin/${t.slug}/settings`} className="shrink-0 font-bold text-accent hover:underline">Configurer</Link>
              </div>
              <p className="mt-1 text-muted">
                Stripe : {t.stripeAccount ? (t.chargesEnabled ? 'prêt' : 'incomplet') : 'aucun'} · en ligne {t.payOnlineEnabled ? 'activé' : 'non activé'} · commission {(t.feeBps / 100).toFixed(1)} %
              </p>
              <p className="mt-1 tabular-nums">
                En ligne <strong>{euro(t.onlineRevenue)}</strong> · comptoir <strong>{euro(t.counterRevenue)}</strong> · ma part <strong>{euro(t.feeCents)}</strong>
                {t.refunded > 0 && ` · ${t.refunded} remboursée(s)`}
              </p>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[860px]">
            <thead className="border-b border-line bg-bg/60">
              <tr><Th>Snack</Th><Th>Compte Stripe</Th><Th>Option activée</Th><Th className="text-right">Commission</Th><Th className="text-right">En ligne</Th><Th className="text-right">Comptoir</Th><Th className="text-right">Ma part</Th><Th className="text-right">Remboursées</Th><Th /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((t) => (
                <tr key={t.id} className="hover:bg-bg/60">
                  <Td><span className="font-bold">{t.name}</span> <TenantStatus status={t.status} /></Td>
                  <Td>{t.stripeAccount ? (t.chargesEnabled ? <Badge tone="ok">Prêt · …{t.stripeAccount.slice(-4)}</Badge> : <Badge tone="warn">Incomplet · …{t.stripeAccount.slice(-4)}</Badge>) : <span className="text-muted">Aucun</span>}</Td>
                  <Td>{t.payOnlineEnabled ? <Badge tone="accent">Oui</Badge> : <span className="text-muted">Non</span>}</Td>
                  <Td className="text-right tabular-nums">{(t.feeBps / 100).toFixed(1)} %</Td>
                  <Td className="text-right tabular-nums">{euro(t.onlineRevenue)}</Td>
                  <Td className="text-right tabular-nums">{euro(t.counterRevenue)}</Td>
                  <Td className="text-right font-bold tabular-nums">{euro(t.feeCents)}</Td>
                  <Td className="text-right tabular-nums">{t.refunded}</Td>
                  <Td><Link href={`/admin/${t.slug}/settings`} className="text-sm font-bold text-accent hover:underline">Configurer</Link></Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Remboursements (30 jours)" padded={false}>
          <ul className="divide-y divide-line">
            {refunds.length === 0 && <li className="p-5 text-sm text-muted">Aucun remboursement.</li>}
            {refunds.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-[14.5px]">
                <span className="w-12 font-bold tabular-nums">#{r.number}</span>
                <span className="min-w-0 flex-1 basis-[calc(100%-4rem)] truncate sm:basis-0">{r.customer} <span className="text-muted">· {r.tenantName}</span></span>
                <span className="ml-auto font-semibold tabular-nums sm:ml-0">{euro(r.totalCents)}</span>
                <span className="w-24 text-right text-xs text-muted">{ago(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Santé des paiements" padded={false}>
          <ul className="divide-y divide-line">
            <li className="px-5 py-3 text-sm">
              <strong>Derniers appels du webhook Stripe</strong>
              {hooks.length === 0 ? <p className="mt-1 text-muted">Aucun appel reçu.</p> : <ul className="mt-1.5 space-y-0.5 text-muted">{hooks.map((h) => <li key={h.id}>{String(h.details.type ?? '')} · {ago(h.at)}</li>)}</ul>}
            </li>
            <li className="px-5 py-3 text-sm">
              <strong>Remboursements échoués</strong>
              {failed.length === 0 ? <p className="mt-1 text-ok">Aucun.</p> : <ul className="mt-1.5 space-y-0.5 text-danger">{failed.map((h) => <li key={h.id}>{h.tenantSlug ?? '?'} · {ago(h.at)}</li>)}</ul>}
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}
