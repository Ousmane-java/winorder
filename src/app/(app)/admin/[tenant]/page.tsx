import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, PauseCircle } from 'lucide-react';
import { requireAccess } from '@/lib/auth';
import { deltaPercent, loadStats } from '@/lib/data/stats';
import { expireStaleOrders } from '@/lib/data/board';
import { SNACK_VISIBLE } from '@/lib/orders/visible';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { MoneyCards } from '@/components/admin/money-cards';
import { OperatorOverview } from '@/components/admin/operator-overview';
import { TodoList } from '@/components/admin/todo-list';
import { runGoLiveChecks } from '@/lib/golive';
import { MfaBanner } from '@/components/security/mfa-banner';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Accueil' };

export default function OverviewPage(props: PageProps<'/admin/[tenant]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview params={props.params} />
    </Suspense>
  );
}

async function Overview({ params }: Pick<PageProps<'/admin/[tenant]'>, 'params'>) {
  const { tenant: slug } = await params;
  const { tenant, role } = await requireAccess(slug, 'manager');
  // Winorder voit l’état et les réglages du snack, jamais ses commandes ni ses ventes
  if (role === 'operator') return <OperatorOverview tenant={tenant} />;
  const admin = createSupabaseAdminClient();
  // les commandes au comptoir oubliées expirent même si l’écran de service n’est pas ouvert
  await expireStaleOrders(tenant.id, tenant.counter_expiry_minutes);

  const [stats, checks, active, unavailable] = await Promise.all([
    // l’accueil ne montre qu’aujourd’hui (comparé à hier) ; le reste est dans « Chiffres »
    loadStats(tenant.id, tenant.timezone, 2),
    runGoLiveChecks(admin, tenant.id),
    admin.from('orders').select('status').eq('tenant_id', tenant.id).in('status', ['awaiting_payment', 'preparing', 'ready']).or(SNACK_VISIBLE),
    admin.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id).eq('is_available', false),
  ]);

  const today = stats.days[stats.days.length - 1]!;
  const yesterday = stats.days[stats.days.length - 2];
  const revenueDelta = yesterday ? deltaPercent(today.revenue, yesterday.revenue) : null;
  const counts = { awaiting_payment: 0, preparing: 0, ready: 0 };
  for (const o of active.data ?? []) counts[o.status as keyof typeof counts]++;
  const trend = (v: number | null) =>
    v === null ? undefined : `${v >= 0 ? '+' : ''}${v} % vs hier`;

  const live = tenant.status === 'live';
  const todo = <TodoList checks={checks} live={live} slug={slug} operator={false} />;

  return (
    <>
      <MfaBanner role={role} slug={slug} />
      <PageHeader title="Accueil" />

      {!live && todo}

      {(!live || !tenant.ordering_enabled || (unavailable.count ?? 0) > 0) && (
        <div className="mb-6 space-y-2">
          {!live && (
            <p className="flex items-center gap-2.5 rounded-card border border-warn/30 bg-warn-soft px-4 py-3 text-sm font-semibold text-warn">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
              Le site est hors ligne : les clients ne peuvent pas commander.
            </p>
          )}
          {!tenant.ordering_enabled && (
            <p className="flex items-center gap-2.5 rounded-card border border-warn/30 bg-warn-soft px-4 py-3 text-sm font-semibold text-warn">
              <PauseCircle className="size-4 shrink-0" aria-hidden />
              <span>
                Les commandes en ligne sont en pause.{' '}
                {tenant.pause_message && typeof tenant.pause_message === 'object' && (tenant.pause_message as { fr?: string }).fr
                  ? 'Tes clients lisent : « ' + (tenant.pause_message as { fr?: string }).fr + ' »'
                  : 'Tes clients voient le texte par défaut.'}{' '}
                <Link href={`/service/${slug}`} className="underline underline-offset-4">Reprendre depuis l’écran de service</Link>
              </span>
            </p>
          )}
          {(unavailable.count ?? 0) > 0 && (
            <Link href={`/admin/${slug}/catalog`} className="flex items-center justify-between gap-2.5 rounded-card border border-line bg-surface px-4 py-3 text-sm font-semibold transition hover:border-ink/30">
              <span>{unavailable.count} produit{(unavailable.count ?? 0) > 1 ? 's' : ''} en rupture</span>
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      )}

      <Link href={`/service/${slug}`} className="mb-4 block rounded-card border border-line bg-surface p-4 transition hover:border-ink/30">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-muted">En cours maintenant</p>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-extrabold text-accent-fg lg:hidden">
            Lancer le service
            <ArrowRight className="size-4" aria-hidden />
          </span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-3 text-center">
          {(
            [
              [counts.awaiting_payment, 'À encaisser', 'bg-warn-soft text-warn'],
              [counts.preparing, 'En préparation', 'bg-accent-soft text-accent'],
              [counts.ready, 'Prêtes', 'bg-ok-soft text-ok'],
            ] as const
          ).map(([n, text, tone]) => (
            <div key={text} className={`rounded-card px-1 py-2.5 ${tone}`}>
              <p className="text-3xl font-extrabold leading-none tabular-nums">{n}</p>
              <p className="mt-1 text-xs font-bold leading-tight">{text}</p>
            </div>
          ))}
        </div>
      </Link>

      <h2 className="mb-2 mt-6 text-lg font-extrabold">Aujourd’hui</h2>
      <MoneyCards
        total={{ orders: today.orders, cents: today.revenue }}
        online={{ orders: stats.today.online.orders, cents: stats.today.online.revenue }}
        counter={{ orders: stats.today.counter.orders, cents: stats.today.counter.revenue }}
        trend={trend(revenueDelta)}
        tone={revenueDelta === null ? 'neutral' : revenueDelta >= 0 ? 'up' : 'down'}
      />

      {live && todo}
    </>
  );
}
