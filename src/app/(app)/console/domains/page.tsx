import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { applePayRegistrationEnabled } from '@/lib/domains/applepay';
import { getDomainConfig } from '@/lib/domains/config';
import { hostingConfig } from '@/lib/domains/hosting';
import { listAllDomains } from '@/lib/domains/store';
import { Card, PageHeader, PageSkeleton, Stat } from '@/components/admin/ui';
import { DomainActions } from '@/components/console/domains-ui';
import { Td, Th, ago } from '@/components/console/ui';
import { Badge } from '@/components/ui/field';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Domaines' };

export default function DomainsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Domains />
    </Suspense>
  );
}

const statusBadge = (s: string) => (s === 'verified' ? <Badge tone="ok">Vérifié</Badge> : s === 'error' ? <Badge tone="warn">À corriger</Badge> : <Badge tone="neutral">En attente</Badge>);
const hostingBadge = (state: string, verified: boolean) => {
  if (!verified) return <span className="text-muted">—</span>;
  return state === 'ok' ? <Badge tone="ok">Actif</Badge> : state === 'error' ? <Badge tone="danger">Erreur</Badge> : state === 'pending' ? <Badge tone="warn">En attente DNS</Badge> : <Badge tone="warn">À ajouter</Badge>;
};
const appleBadge = (state: string, verified: boolean) => (!verified ? <span className="text-muted">—</span> : state === 'registered' ? <Badge tone="ok">Actif</Badge> : state === 'error' ? <Badge tone="danger">Erreur</Badge> : <Badge tone="neutral">À faire</Badge>);

async function Domains() {
  await connection();
  const cfg = getDomainConfig();
  const hosting = hostingConfig();
  const applePay = applePayRegistrationEnabled();
  const rows = await listAllDomains();
  const custom = rows.filter((d) => d.kind === 'custom');
  const toAdd = custom.filter((d) => d.status === 'verified' && d.hosting_state !== 'ok');
  return (
    <>
      <PageHeader title="Domaines" description="Adresses de tous les snacks : domaines personnalisés, vérification DNS, activation chez l’hébergeur et Apple Pay." />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Stat label="Domaines personnalisés" value={String(custom.length)} />
        <Stat label="Vérifiés" value={String(custom.filter((d) => d.status === 'verified').length)} />
        <Stat label="En attente ou à corriger" value={String(custom.filter((d) => d.status !== 'verified').length)} />
        <Stat label="À activer chez l’hébergeur" value={String(toAdd.length)} hint={toAdd.length ? 'ajout manuel ou par l’API' : undefined} tone={toAdd.length ? 'down' : undefined} />
      </div>

      <Card title="Configuration du serveur" className="mt-6">
        <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          <div><dt className="font-bold">Adresses automatiques</dt><dd className="text-muted">{cfg.rootDomain ? `<snack>.${cfg.rootDomain}` : 'non configurées (PLATFORM_ROOT_DOMAIN absent) : le site reste sur /fr/<snack>'}</dd></div>
          <div><dt className="font-bold">Adresse de la plateforme</dt><dd className="text-muted">{cfg.siteOrigin ?? 'non configurée (NEXT_PUBLIC_SITE_URL)'}</dd></div>
          <div><dt className="font-bold">Hébergeur</dt><dd className="text-muted">{hosting.mode === 'vercel' ? 'API Vercel branchée : les domaines vérifiés sont ajoutés automatiquement.' : 'Mode manuel : ajoute chaque domaine vérifié dans le tableau de bord de l’hébergeur, puis marque-le « Ajouté ».'}</dd></div>
          <div><dt className="font-bold">Apple Pay</dt><dd className="text-muted">{applePay ? 'Enregistrement automatique chez Stripe activé.' : 'Mode manuel : enregistre le domaine dans Stripe (Paramètres > Moyens de paiement > Domaines), puis marque « Apple Pay fait ».'}</dd></div>
          <div><dt className="font-bold">Cible DNS donnée aux snacks</dt><dd className="text-muted">CNAME {cfg.cnameTargets.join(', ')} · A {cfg.apexIps.join(', ')}</dd></div>
        </dl>
      </Card>

      <Card title="Tous les domaines" className="mt-6" padded={false}>
        {rows.length === 0 ? (
          <p className="p-5 text-sm text-muted">Aucun domaine pour l’instant. Les adresses automatiques apparaissent dès qu’un gérant ouvre sa page « Connexions ».</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead className="border-b border-line bg-bg/60">
                <tr><Th>Domaine</Th><Th>Snack</Th><Th>Type</Th><Th>Statut</Th><Th>Hébergeur</Th><Th>Apple Pay</Th><Th>Dernière vérification</Th><Th /></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((d) => (
                  <tr key={d.id} className="align-top hover:bg-bg/60">
                    <Td><span className="font-bold">{d.domain}</span>{d.is_primary && <span className="ml-2 text-xs font-bold text-accent">principal</span>}</Td>
                    <Td>{d.tenant_name}</Td>
                    <Td>{d.kind === 'generic' ? 'Automatique' : 'Personnalisé'}</Td>
                    <Td>{statusBadge(d.status)}{d.last_error && d.status !== 'verified' && <span className="mt-1 block max-w-xs text-xs text-muted">{d.last_error}</span>}</Td>
                    <Td>{d.kind === 'generic' ? <span className="text-muted">—</span> : <>{hostingBadge(d.hosting_state, d.status === 'verified')}{d.hosting_error && <span className="mt-1 block max-w-xs text-xs text-danger">{d.hosting_error}</span>}</>}</Td>
                    <Td>{d.kind === 'generic' ? <span className="text-muted">—</span> : appleBadge(d.apple_pay_state, d.status === 'verified')}</Td>
                    <Td className="whitespace-nowrap text-sm text-muted">{d.kind === 'generic' ? '—' : d.last_checked_at ? ago(d.last_checked_at) : 'jamais'}</Td>
                    <Td>{d.kind === 'custom' && <DomainActions id={d.id} domain={d.domain} verified={d.status === 'verified'} hosted={d.hosting_state === 'ok'} hostingManual={hosting.mode === 'manual'} applePayEnabled={applePay} />}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
