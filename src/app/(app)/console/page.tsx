import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { countUnreadTickets, loadAlerts, loadBilling, loadBillingOverview, loadTenantSummaries } from '@/lib/data/platform';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { SCREEN_SILENCE_MS } from '@/lib/service';
import { euro } from '@/components/admin/charts';
import { PageHeader, PageSkeleton, Stat } from '@/components/admin/ui';
import { LiveRefresh } from '@/components/console/live';
import { SnackTable } from '@/components/console/snack-table';
import { AlertList, isRecent } from '@/components/console/ui';
import { Badge } from '@/components/ui/field';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Vue d’ensemble' };

export default function ConsoleHome() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  await connection();
  const [tenants, billing, money, alerts, tickets, leads] = await Promise.all([
    loadTenantSummaries(),
    loadBilling(),
    loadBillingOverview(),
    loadAlerts(),
    countUnreadTickets(),
    createSupabaseAdminClient().from('demo_requests').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ]);
  const critical = alerts.filter((a) => a.severity === 'critical').length;
  const by = (status: string) => tenants.filter((t) => t.status === status).length;
  const live = tenants.filter((t) => t.status === 'live' && !t.isDemo);
  const connected = live.filter((t) => isRecent(t.screenSeenAt, SCREEN_SILENCE_MS)).length;
  const commission = tenants.reduce((n, t) => n + t.feeCents, 0);
  const newLeads = leads.count ?? 0;

  return (
    <>
      <PageHeader
        title="Tour de contrôle"
        description="L’état de la plateforme et ce qui demande ton action. Les commandes et les clients restent chez chaque snack."
        actions={<LiveRefresh seconds={15} />}
      />

      <section aria-label="Problèmes en direct" className="mb-8">
        <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
          Problèmes en direct
          {alerts.length > 0 && <Badge tone={critical > 0 ? 'danger' : 'warn'}>{alerts.length}</Badge>}
        </h2>
        <AlertList alerts={alerts.slice(0, 8)} />
        {alerts.length > 8 && <p className="mt-2 text-sm text-muted">… et {alerts.length - 8} autre(s) point(s) de moindre importance.</p>}
      </section>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Snacks en ligne" value={String(by('live'))} hint={`${by('pending_review')} à valider · ${by('draft') + by('configuring')} en préparation`} />
        <Stat label="Écrans de service allumés" value={`${connected} / ${live.length}`} hint="snacks en ligne, hors démo" />
        <Stat label="Messages à lire" value={String(tickets.operator)} hint="support des snacks" tone={tickets.operator > 0 ? 'down' : 'neutral'} />
        <Stat label="Demandes de démo" value={String(newLeads)} hint={newLeads > 0 ? 'réponse promise sous 24 h' : 'tout est traité'} tone={newLeads > 0 ? 'down' : 'neutral'} />
        <Stat label="Abonnements par mois" value={euro(money.mrrCents)} hint="ce que les snacks te paient" />
        <Stat label="Encaissé ce mois" value={euro(money.collectedMonthCents)} hint="abonnements et mises en place reçus" />
        <Stat label="Échéances en retard" value={euro(money.overdueCents)} hint={money.overdueCents > 0 ? 'à relancer' : 'aucun retard'} tone={money.overdueCents > 0 ? 'down' : 'neutral'} />
        <Stat label="Commission en ligne" value={euro(commission)} hint="estimation, 30 derniers jours" />
      </div>

      <div className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">Tes snacks</h2>
          <Link href="/console/snacks/new" className="text-sm font-bold text-accent hover:underline">+ Nouveau snack</Link>
        </div>
        <SnackTable rows={tenants.filter((t) => t.status !== 'archived')} billing={billing} />
      </div>
    </>
  );
}
