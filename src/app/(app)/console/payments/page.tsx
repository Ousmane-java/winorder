import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, TestTube2 } from 'lucide-react';
import { loadAudit, loadTenantSummaries } from '@/lib/data/platform';
import { paymentsMode } from '@/lib/payments/config';
import { feeLabel } from '@/lib/payments/fee';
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
  const [tenants, hooks, failed] = await Promise.all([loadTenantSummaries(), loadAudit({ prefix: 'stripe.webhook', limit: 8 }), loadAudit({ prefix: 'order.refund_failed', limit: 10 })]);
  const mode = paymentsMode();
  // le snack de démonstration n'apparaît que s'il propose le paiement en ligne (une alerte peut le concerner)
  const rows = tenants.filter((t) => t.status !== 'archived' && (!t.isDemo || t.payOnlineEnabled));
  const commission = rows.reduce((n, t) => n + t.feeCents, 0);
  const offered = rows.filter((t) => t.payOnlineEnabled);
  return (
    <>
      <PageHeader title="Paiements" description="Qui peut être payé en ligne, et ta commission. L’argent des ventes va directement sur le compte Stripe de chaque snack." />
      {mode !== 'stripe' && (
        <p className="mb-6 flex items-start gap-3 rounded-card border border-warn/40 bg-warn-soft px-4 py-3.5 text-[15px] font-semibold text-warn">
          {mode === 'demo' ? <TestTube2 className="mt-0.5 size-5 shrink-0" aria-hidden /> : <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />}
          {mode === 'demo' ? 'Serveur en mode démonstration : fausse carte, aucun vrai débit.' : 'Le paiement en ligne n’est pas configuré sur ce serveur.'}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
        <Stat label="Paiement en ligne proposé" value={`${offered.length} / ${rows.length}`} hint="snacks" />
        <Stat label="Comptes Stripe prêts" value={String(rows.filter((t) => t.chargesEnabled).length)} hint={offered.some((t) => !t.chargesEnabled) ? 'au moins un reste à terminer' : 'rien à terminer'} />
        <Stat label="Ma commission (30 j)" value={euro(commission)} hint="sur les paiements en ligne, remboursements exclus" />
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
                Stripe : {t.stripeAccount ? (t.chargesEnabled ? 'prêt' : 'incomplet') : 'aucun'} · en ligne {t.payOnlineEnabled ? 'activé' : 'non activé'}
              </p>
              <p className="mt-1 tabular-nums">
                Commission : {feeLabel(t.feeBps, t.feeFixedCents)} · ma part <strong>{euro(t.feeCents)}</strong>
              </p>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[720px]">
            <thead className="border-b border-line bg-bg/60">
              <tr><Th>Snack</Th><Th>Compte Stripe</Th><Th>Option activée</Th><Th className="text-right">Commission</Th><Th className="text-right">Ma part (30 j)</Th><Th /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.length === 0 && <tr><Td className="text-muted">Aucun snack.</Td></tr>}
              {rows.map((t) => (
                <tr key={t.id} className="hover:bg-bg/60">
                  <Td><span className="font-bold">{t.name}</span> <TenantStatus status={t.status} /></Td>
                  <Td>{t.stripeAccount ? (t.chargesEnabled ? <Badge tone="ok">Prêt · …{t.stripeAccount.slice(-4)}</Badge> : <Badge tone="warn">Incomplet · …{t.stripeAccount.slice(-4)}</Badge>) : <span className="text-muted">Aucun</span>}</Td>
                  <Td>{t.payOnlineEnabled ? <Badge tone="accent">Oui</Badge> : <span className="text-muted">Non</span>}</Td>
                  <Td className="text-right tabular-nums">{feeLabel(t.feeBps, t.feeFixedCents)}</Td>
                  <Td className="text-right font-bold tabular-nums">{euro(t.feeCents)}</Td>
                  <Td><Link href={`/admin/${t.slug}/settings`} className="text-sm font-bold text-accent hover:underline">Configurer</Link></Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Santé des paiements" padded={false}>
          <ul className="divide-y divide-line">
            <li className="px-5 py-3 text-sm">
              <strong>Derniers appels du webhook Stripe</strong>
              {hooks.length === 0 ? <p className="mt-1 text-muted">Aucun appel reçu.</p> : <ul className="mt-1.5 space-y-0.5 text-muted">{hooks.map((h) => <li key={h.id}>{String(h.details.type ?? '')} · {ago(h.at)}</li>)}</ul>}
            </li>
            <li className="px-5 py-3 text-sm">
              <strong>Remboursements échoués (préviens le snack)</strong>
              {failed.length === 0 ? <p className="mt-1 text-ok">Aucun.</p> : <ul className="mt-1.5 space-y-0.5 text-danger">{failed.map((h) => <li key={h.id}>{h.tenantSlug ?? '?'} · {ago(h.at)}</li>)}</ul>}
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}
