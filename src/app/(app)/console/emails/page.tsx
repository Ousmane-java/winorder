import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { maskEmail } from '@/lib/email/address';
import { emailMode, resendConfig } from '@/lib/email/config';
import { KINDS, isKind } from '@/lib/email/kinds';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { buttonClasses } from '@/components/ui/button';
import { Badge, Select } from '@/components/ui/field';
import { Card, PageHeader, PageSkeleton, Stat } from '@/components/admin/ui';
import { ago } from '@/components/console/ui';
import { RetryButton } from './retry-button';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'E-mails envoyés' };

export default function EmailsPage(props: PageProps<'/console/emails'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Emails searchParams={props.searchParams} />
    </Suspense>
  );
}

const STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' | 'accent' }> = {
  queued: { label: 'En attente', tone: 'accent' },
  sending: { label: 'En cours', tone: 'accent' },
  sent: { label: 'Envoyé', tone: 'ok' },
  logged: { label: 'Journalisé (non envoyé)', tone: 'neutral' },
  failed: { label: 'Échec', tone: 'danger' },
  bounced: { label: 'Rebondi', tone: 'danger' },
  complained: { label: 'Signalé', tone: 'danger' },
  cancelled: { label: 'Annulé (limite)', tone: 'warn' },
  suppressed: { label: 'Adresse bloquée', tone: 'warn' },
};

/** Il y a 24 heures (page dynamique : calculé à chaque requête). */
const since24h = () => new Date(Date.now() - 86_400_000).toISOString();

/** L’objet d’un e-mail au gérant peut finir par le nombre de commandes en attente : ce n’est pas à la console de le voir. */
const subjectWithoutOrders = (subject: string) => subject.replace(/ · \d+ (commande|order)\(s\).*$/, '');

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

async function Emails({ searchParams }: Pick<PageProps<'/console/emails'>, 'searchParams'>) {
  await connection();
  const sp = await searchParams;
  const status = Object.hasOwn(STATUS, one(sp.status)) ? one(sp.status) : '';
  const kind = isKind(one(sp.kind)) ? one(sp.kind) : '';
  const tenant = one(sp.tenant).replace(/[^a-z0-9-]/g, '');
  const admin = createSupabaseAdminClient();

  const { data: tenants } = await admin.from('tenants').select('id, slug, name').order('name');
  const tenantRow = tenants?.find((t) => t.slug === tenant);
  let q = admin.from('email_outbox').select('id, created_at, tenant_id, kind, recipient, status, attempts, last_error, subject, sent_at').order('created_at', { ascending: false }).limit(200);
  if (status) q = q.eq('status', status);
  if (kind) q = q.eq('kind', kind);
  if (tenantRow) q = q.eq('tenant_id', tenantRow.id);
  const [{ data: rows }, { data: recent }] = await Promise.all([q, admin.from('email_outbox').select('status').gte('created_at', since24h()).limit(5000)]);

  const count = (s: string[]) => (recent ?? []).filter((r) => s.includes(r.status)).length;
  const nameOf = new Map((tenants ?? []).map((t) => [t.id, t.name]));
  const mode = emailMode();
  const cfg = resendConfig();
  const checks: [string, string][] = [
    ['Mode d’envoi', mode === 'resend' ? 'Réel (Resend)' : 'Journal seulement (aucun e-mail réel)'],
    ['Clé Resend', process.env.RESEND_API_KEY ? 'configurée' : 'absente'],
    ['Adresse d’envoi', cfg ? 'configurée' : 'absente ou invalide'],
    ['Secret des rebonds (webhook)', process.env.RESEND_WEBHOOK_SECRET ? 'configuré' : 'absent'],
    ['Secret du planificateur', process.env.CRON_SECRET ? 'configuré' : 'absent'],
  ];

  return (
    <>
      <PageHeader title="E-mails envoyés" description="Le journal des e-mails automatiques adressés aux gérants et aux équipes : état, essais, erreurs, rebonds. Les adresses sont partiellement masquées ; aucun mot de passe n’y figure." />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Envoyés (24 h)" value={String(count(['sent']))} tone="up" />
        <Stat label="Journalisés (24 h)" value={String(count(['logged']))} />
        <Stat label="En attente / essais" value={String(count(['queued', 'sending']))} tone="neutral" />
        <Stat label="Échecs et rebonds (24 h)" value={String(count(['failed', 'bounced', 'complained']))} tone={count(['failed', 'bounced', 'complained']) > 0 ? 'down' : 'neutral'} />
      </div>

      <Card title="Configuration de l’envoi" className="mb-4">
        <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          {checks.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-line py-1.5">
              <dt className="text-muted">{k}</dt>
              <dd className="font-bold">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <form method="get" className="mb-4 grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-4">
        <Select name="status" defaultValue={status} aria-label="Statut">
          <option value="">Tous les statuts</option>
          {Object.entries(STATUS).map(([value, s]) => (
            <option key={value} value={value}>
              {s.label}
            </option>
          ))}
        </Select>
        <Select name="kind" defaultValue={kind} aria-label="Type">
          <option value="">Tous les types</option>
          {Object.values(KINDS).map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
        </Select>
        <Select name="tenant" defaultValue={tenant} aria-label="Snack">
          <option value="">Tous les snacks</option>
          {(tenants ?? []).map((t) => (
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
          {(rows ?? []).length === 0 && <li className="p-6 text-sm text-muted">Aucun e-mail pour ces critères.</li>}
          {(rows ?? []).map((r) => {
            const s = STATUS[r.status] ?? { label: r.status, tone: 'neutral' as const };
            // une invitation contient un lien secret non enregistré : on la refait depuis la fiche du snack
            const retryable = r.kind !== 'manager_invite' && (r.status === 'failed' || r.status === 'bounced' || r.status === 'cancelled');
            return (
              <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <span className="w-28 shrink-0 text-muted" title={new Date(r.created_at).toLocaleString('fr-FR')}>
                  {ago(r.created_at)}
                </span>
                <Badge tone={s.tone}>{s.label}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{subjectWithoutOrders(r.subject)}</p>
                  <p className="text-muted">
                    {isKind(r.kind) ? KINDS[r.kind].label : r.kind} · {maskEmail(r.recipient)} · {r.tenant_id ? (nameOf.get(r.tenant_id) ?? 'snack supprimé') : 'Winorder'}
                    {r.attempts > 1 ? ` · ${r.attempts} essais` : ''}
                  </p>
                  {r.last_error && <p className="mt-0.5 text-danger">{r.last_error}</p>}
                </div>
                {retryable && <RetryButton id={r.id} />}
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
