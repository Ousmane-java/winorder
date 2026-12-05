import { Suspense } from 'react';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { loadSecurityOverview } from '@/lib/data/security';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { MfaStatus, PolicySelect, ResetMfaButton } from '@/components/console/security-controls';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Sécurité des comptes' };

export default function SecurityPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Security />
    </Suspense>
  );
}

const ROLE: Record<string, string> = { manager: 'Gérant', staff: 'Équipe' };

async function Security() {
  await connection();
  const o = await loadSecurityOverview();
  return (
    <>
      <PageHeader
        title="Sécurité des comptes"
        description="Double authentification (code d’une application sur le téléphone) : obligatoire pour les opérateurs, au choix pour chaque snack. Les comptes qui l’ont activée doivent toujours la valider pour entrer."
      />
      {o.mode === 'off' && (
        <p role="note" className="mb-4 rounded-card border border-warn/30 bg-warn-soft px-4 py-3 text-sm font-semibold text-warn">
          Mode développement : les obligations ci-dessous ne sont pas appliquées (réglage MFA_POLICY). En production, elles le sont toujours.
        </p>
      )}
      <Card title="Opérateurs de la plateforme" description="Obligatoire en production : sans double authentification, aucun accès à la console ni aux réglages des snacks." padded={false}>
        <ul className="divide-y divide-line">
          {o.operators.map((op) => (
            <li key={op.userId} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="font-semibold">{op.email}</span>
              <MfaStatus has={op.hasMfa} />
            </li>
          ))}
        </ul>
      </Card>
      <div className="mt-6 space-y-4">
        {o.tenants.map((t) => (
          <Card key={t.slug} title={t.name} description={`/${t.slug}`} padded={false}>
            <div className="border-b border-line px-5 py-4">
              <p className="mb-1.5 text-sm font-semibold">Double authentification pour ce snack</p>
              <PolicySelect slug={t.slug} value={t.policy} />
            </div>
            <ul className="divide-y divide-line">
              {t.members.length === 0 && <li className="px-5 py-3 text-sm text-muted">Aucun compte.</li>}
              {t.members.map((m) => (
                <li key={m.userId} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{m.email}</span> <span className="text-muted">· {ROLE[m.role] ?? m.role}</span>
                  </span>
                  <MfaStatus has={m.hasMfa} />
                  {m.hasMfa && <ResetMfaButton userId={m.userId} email={m.email} />}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
