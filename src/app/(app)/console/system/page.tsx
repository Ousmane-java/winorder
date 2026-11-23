import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { CheckCircle2, CircleAlert, TriangleAlert } from 'lucide-react';
import { getPlatformSettings, loadAudit, loadBlocked, runHealthChecks } from '@/lib/data/platform';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { LiveRefresh } from '@/components/console/live';
import { KillSwitch, MaintenanceControls, UnblockButton } from '@/components/console/system-controls';
import { ago } from '@/components/console/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Système' };

export default function SystemPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <System />
    </Suspense>
  );
}

const ICON = { ok: [CheckCircle2, 'text-ok'], warn: [TriangleAlert, 'text-warn'], bad: [CircleAlert, 'text-danger'] } as const;

async function System() {
  await connection();
  const [checks, settings, blocked, logins, maint] = await Promise.all([runHealthChecks(), getPlatformSettings(), loadBlocked(), loadAudit({ prefix: 'auth.login_failed', limit: 15 }), loadAudit({ prefix: 'maintenance', limit: 3 })]);
  const retention = Math.max(30, Number(process.env.ORDER_RETENTION_DAYS) || 365);
  const worst = checks.some((c) => c.state === 'bad') ? 'bad' : checks.some((c) => c.state === 'warn') ? 'warn' : 'ok';
  return (
    <>
      <PageHeader title="Système" description="Santé de la plateforme, interrupteur général, sécurité et maintenance." actions={<LiveRefresh seconds={30} />} />

      <Card title="Santé" description={worst === 'ok' ? 'Tout est en ordre.' : worst === 'warn' ? 'Quelques points à surveiller.' : 'Au moins un point demande une action.'}>
        <ul className="space-y-3">
          {checks.map((c) => {
            const [Icon, tone] = ICON[c.state];
            return (
              <li key={c.label} className="flex items-start gap-3">
                <Icon className={'mt-0.5 size-5 shrink-0 ' + tone} aria-hidden />
                <span className="text-[14.5px]">
                  <strong>{c.label}</strong> <span className="text-muted">— {c.detail}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Interrupteur général" description="En cas de panne grave, d’attaque ou de maintenance : coupe les commandes partout en un clic." className="mt-6">
        <KillSwitch paused={settings.orderingPaused} message={settings.message ?? ''} />
        {settings.updatedAt && <p className="mt-3 text-xs text-muted">Dernière modification {ago(settings.updatedAt)}{settings.updatedBy ? ' par ' + settings.updatedBy : ''}.</p>}
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Maintenance et RGPD">
          <MaintenanceControls retentionDays={retention} />
          {maint[0] && <p className="mt-4 text-xs text-muted">Dernière exécution {ago(maint[0].at)} : {String(maint[0].details.summary ?? '')}</p>}
        </Card>
        <Card title="Appareils bloqués" description="Empreintes anonymes d’appareils interdits de commande (fausses commandes)." padded={false}>
          <ul className="divide-y divide-line">
            {blocked.length === 0 && <li className="p-5 text-sm text-muted">Aucun appareil bloqué.</li>}
            {blocked.map((b) => (
              <li key={b.ipHash} className="flex items-center gap-3 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <code className="text-xs">{b.ipHash.slice(0, 10)}…</code>
                  <span className="block text-muted">{b.reason ?? 'sans raison'} · {ago(b.createdAt)}{b.by ? ' · ' + b.by : ''}</span>
                </span>
                <UnblockButton ipHash={b.ipHash} />
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title="Connexions échouées récentes" description="Des échecs répétés sur un même compte déclenchent une alerte critique." className="mt-6" padded={false}>
        <ul className="divide-y divide-line">
          {logins.length === 0 && <li className="p-5 text-sm text-muted">Aucune tentative échouée récente.</li>}
          {logins.map((l) => (
            <li key={l.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
              <span className="min-w-0 flex-1 truncate font-semibold">{l.actor ?? '?'}</span>
              <span className="text-xs text-muted">{ago(l.at)}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="À faire avant la mise en production" className="mt-6">
        <ul className="list-disc space-y-1.5 pl-5 text-[14.5px] text-ink/85">
          <li>Activer les sauvegardes automatiques et la restauration à un instant précis (Supabase, offre payante).</li>
          <li>Configurer l’envoi d’e-mails (SMTP) : sans lui, « mot de passe oublié » n’envoie rien.</li>
          <li>Définir CRON_SECRET et planifier l’appel quotidien de /api/cron/daily.</li>
          <li>Retirer PAYMENTS_MODE=demo et renseigner les clés Stripe.</li>
          <li>Exiger la double authentification sur les comptes opérateur (Supabase Auth).</li>
        </ul>
      </Card>
    </>
  );
}
