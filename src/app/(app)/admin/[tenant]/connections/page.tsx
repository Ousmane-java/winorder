import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireAccess } from '@/lib/auth';
import { getDomainConfig } from '@/lib/domains/config';
import { loadConnections } from '@/lib/domains/connections';
import { dnsInstructions } from '@/lib/domains/instructions';
import { ensureGenericDomain } from '@/lib/domains/store';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { ConnectionsBoard } from '@/components/admin/connections-board';
import type { DomainView } from '@/components/admin/connections-domains';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Connexions' };

export default function ConnectionsPage(props: PageProps<'/admin/[tenant]/connections'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Connections params={props.params} />
    </Suspense>
  );
}

async function Connections({ params }: Pick<PageProps<'/admin/[tenant]/connections'>, 'params'>) {
  const { tenant: slug } = await params;
  // réservé au gérant ; l'opérateur le voit aussi (configuration d'un snack)
  const { tenant } = await requireAccess(slug, 'manager');
  await ensureGenericDomain(tenant);
  const cfg = getDomainConfig();
  const data = await loadConnections(tenant, slug);

  const domains: DomainView[] = data.domains.map((d) => ({
    id: d.id,
    domain: d.domain,
    kind: d.kind as 'generic' | 'custom',
    status: d.status as DomainView['status'],
    isPrimary: d.is_primary,
    hostingState: d.hosting_state as DomainView['hostingState'],
    hostingError: d.hosting_error,
    applePayState: d.apple_pay_state as DomainView['applePayState'],
    lastCheckedAt: d.last_checked_at,
    lastError: d.last_error,
    instructions: d.kind === 'custom' ? dnsInstructions(d.domain, d.verification_token, { cnameTargets: cfg.cnameTargets, apexIps: cfg.apexIps }) : null,
  }));

  return (
    <>
      <PageHeader title="Connexions" description="Paiement, nom de domaine, e-mails et mise en ligne : tout ce qui relie ton snack au reste du monde, vérifié automatiquement." />
      <ConnectionsBoard slug={slug} rows={data.rows} domains={domains} publicUrl={data.publicUrl} rootConfigured={Boolean(cfg.rootDomain)} />
    </>
  );
}
