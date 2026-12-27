import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { loadAudit } from '@/lib/data/platform';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { buttonClasses } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { ago } from '@/components/console/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Journal d’activité' };

export default function JournalPage(props: PageProps<'/console/journal'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Journal searchParams={props.searchParams} />
    </Suspense>
  );
}

const GROUPS: [string, string][] = [
  ['', 'Tout'],
  ['auth', 'Connexions'],
  ['tenant', 'Snacks'],
  ['settings', 'Réglages'],
  ['catalog', 'Carte et prix'],
  ['order', 'Remboursements échoués'],
  ['payments', 'Paiements'],
  ['contract', 'Contrats'],
  ['billing', 'Facturation'],
  ['team', 'Équipes'],
  ['user', 'Comptes'],
  ['support', 'Support'],
  ['stripe', 'Stripe'],
  ['platform', 'Plateforme'],
  ['csp', 'Politique de sécurité du navigateur (CSP)'],
];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

async function Journal({ searchParams }: Pick<PageProps<'/console/journal'>, 'searchParams'>) {
  await connection();
  const sp = await searchParams;
  const tenant = one(sp.tenant).replace(/[^a-z0-9-]/g, '');
  const prefix = one(sp.type).replace(/[^a-z_.]/g, '');
  const [rows, tenants] = await Promise.all([loadAudit({ tenant: tenant || undefined, prefix: prefix || undefined, limit: 300 }), createSupabaseAdminClient().from('tenants').select('slug, name').order('name')]);
  return (
    <>
      <PageHeader title="Journal d’activité" description="Qui a fait quoi, quand et sur quel snack : connexions (réussies ou non), changements de prix, paiements, comptes. Les commandes des snacks n’y figurent pas. Ne contient jamais de mot de passe." />
      <form method="get" className="mb-4 grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-3">
        <Select name="type" defaultValue={prefix} aria-label="Type d’événement">
          {GROUPS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Select name="tenant" defaultValue={tenant} aria-label="Snack">
          <option value="">Tous les snacks</option>
          {(tenants.data ?? []).map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.name}
            </option>
          ))}
        </Select>
        <button type="submit" className={buttonClasses('primary', 'md')}>
          Filtrer
        </button>
      </form>
      <Card padded={false}>
        <ul className="divide-y divide-line">
          {rows.length === 0 && <li className="p-6 text-sm text-muted">Aucun événement.</li>}
          {rows.map((a) => {
            const bad = a.action.includes('failed') || a.action.includes('deleted') || a.action.includes('suspended') || a.action.includes('blocked');
            const details = Object.entries(a.details)
              .map(([k, v]) => k + ': ' + (typeof v === 'object' ? JSON.stringify(v) : String(v)))
              .join(' · ');
            return (
              <li key={a.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <code className={'rounded px-1.5 py-0.5 text-xs font-bold ' + (bad ? 'bg-danger-soft text-danger' : 'bg-ink/[0.06]')}>{a.action}</code>
                <span className="min-w-0 flex-1 text-muted">
                  <span className="font-semibold text-ink">{a.actor ?? 'système'}</span>
                  {a.tenantSlug ? ' · ' + a.tenantSlug : ''}
                  {details ? <span className="block truncate text-xs">{details}</span> : null}
                </span>
                <span className="w-24 shrink-0 text-right text-xs text-muted" title={new Date(a.at).toLocaleString('fr-FR')}>
                  {ago(a.at)}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
