import Link from 'next/link';
import type { BillingRow, TenantSummary } from '@/lib/data/platform';
import { SCREEN_SILENCE_MS } from '@/lib/service';
import { Badge } from '@/components/ui/field';
import { Card } from '@/components/admin/ui';
import { euro } from '@/components/admin/charts';
import { TenantStatus, Td, Th, ago, isRecent } from './ui';

export const BILLING_STATUS = { trial: 'Essai', active: 'À jour', past_due: 'Impayé', cancelled: 'Résilié', none: 'Non renseigné' } as const;

/** Liste des snacks vue par la plateforme : leur état et leur abonnement, jamais leurs commandes ni leurs ventes. */
export function SnackTable({ rows, billing }: { rows: TenantSummary[]; billing: BillingRow[] }) {
  const billingBy = new Map(billing.map((b) => [b.tenantId, b]));
  if (rows.length === 0) return <p className="rounded-card border border-line bg-surface p-5 text-sm text-muted">Aucun restaurant.</p>;
  return (
    <>
      <ul className="space-y-3 lg:hidden">
        {rows.map((t) => (
          <li key={t.id}>
            <Link href={`/console/restaurants/${t.slug}`} className="block rounded-card border border-line bg-surface p-4 transition hover:border-ink/30">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 font-bold">
                  {t.name}
                  <Subtitle t={t} />
                </p>
                <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
                  <SnackStatus t={t} />
                </span>
              </div>
              <SnackFacts t={t} billing={billingBy.get(t.id)} />
            </Link>
          </li>
        ))}
      </ul>
      <Card padded={false} className="hidden lg:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] [&_td]:px-3 [&_th]:px-3">
            <thead className="border-b border-line bg-bg/60">
              <tr>
                <Th>Restaurant</Th><Th>Statut</Th><Th>Écran</Th><Th>Paiement en ligne</Th><Th>Abonnement</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((t) => (
                <tr key={t.id} className="relative cursor-pointer hover:bg-bg/60">
                  <Td>
                    <Link href={`/console/restaurants/${t.slug}`} className="font-bold before:absolute before:inset-0 before:content-[''] hover:text-accent">{t.name}</Link>
                    <Subtitle t={t} />
                  </Td>
                  <Td><span className="flex flex-wrap gap-1.5"><SnackStatus t={t} /></span></Td>
                  <Td><Screen t={t} /></Td>
                  <Td><Online t={t} /></Td>
                  <Td><Subscription b={billingBy.get(t.id)} /></Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

export function SnackFacts({ t, billing }: { t: TenantSummary; billing?: BillingRow }) {
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
      <Fact label="Écran de service"><Screen t={t} /></Fact>
      <Fact label="Paiement en ligne"><Online t={t} /></Fact>
      <Fact label="Abonnement"><Subscription b={billing} /></Fact>
      <Fact label="Comptes">{t.members === 0 ? <Badge tone="warn">Aucun gérant</Badge> : t.members}</Fact>
    </dl>
  );
}

function Subtitle({ t }: { t: TenantSummary }) {
  return <span className="block text-xs font-normal text-muted">/{t.slug}{t.isDemo ? ' · démo' : ''} · {t.members} compte{t.members > 1 ? 's' : ''}</span>;
}

export function SnackStatus({ t }: { t: TenantSummary }) {
  return (
    <>
      <TenantStatus status={t.status} />
      {t.status === 'live' && !t.orderingEnabled && <Badge tone="warn">En pause</Badge>}
    </>
  );
}

function Screen({ t }: { t: TenantSummary }) {
  if (t.status !== 'live') return <span className="text-muted">—</span>;
  if (isRecent(t.screenSeenAt, SCREEN_SILENCE_MS)) return <Badge tone="ok">Connecté</Badge>;
  return <span className="text-muted" title="Dernier signe de vie">{t.screenSeenAt ? `éteint · ${ago(t.screenSeenAt)}` : 'jamais ouvert'}</span>;
}

function Online({ t }: { t: TenantSummary }) {
  if (!t.payOnlineEnabled) return <span className="text-muted">Non proposé</span>;
  if (t.simulatedPayment) return <Badge tone="neutral">Simulé (démo)</Badge>;
  return t.chargesEnabled ? <Badge tone="ok">Prêt</Badge> : <Badge tone="warn">À configurer</Badge>;
}

function Subscription({ b }: { b?: BillingRow }) {
  if (!b || b.status === 'none') return <span className="text-muted" title={BILLING_STATUS.none}>—</span>;
  return (
    <span className="tabular-nums">
      {euro(b.monthlyCents + b.marketingCents)} <Badge tone={b.status === 'past_due' ? 'danger' : b.status === 'active' ? 'ok' : 'neutral'}>{BILLING_STATUS[b.status]}</Badge>
    </span>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-bold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}
