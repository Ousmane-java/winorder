import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { loadStats } from '@/lib/data/stats';
import { parseHours, type TenantRow } from '@/lib/data/tenant';
import { runGoLiveChecks } from '@/lib/golive';
import { DAY_KEYS, SCREEN_SILENCE_MS, openStatus, parseClosures, todayIn } from '@/lib/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { ago, isRecent } from '@/components/console/ui';
import { MoneyCards } from '@/components/admin/money-cards';
import { TodoList } from '@/components/admin/todo-list';
import { PageHeader } from '@/components/admin/ui';
import { cn } from '@/lib/utils';

const DAY_FR: Record<(typeof DAY_KEYS)[number], string> = { mon: 'lundi', tue: 'mardi', wed: 'mercredi', thu: 'jeudi', fri: 'vendredi', sat: 'samedi', sun: 'dimanche' };

type Tone = 'ok' | 'warn' | 'neutral';

/**
 * Accueil d’un snack quand c’est Winorder qui l’ouvre : son état, les chiffres du jour et ce qu’il reste à faire.
 * Winorder voit tout ; annuler, rembourser et exporter les commandes restent au gérant.
 */
export async function OperatorOverview({ tenant }: { tenant: TenantRow }) {
  const admin = createSupabaseAdminClient();
  const { slug } = tenant;
  const base = `/admin/${slug}`;
  const today = todayIn(tenant.timezone);

  const [checks, stats] = await Promise.all([runGoLiveChecks(admin, tenant.id), loadStats(tenant.id, tenant.timezone, 2)]);
  const day = stats.days[stats.days.length - 1]!;

  const closures = parseClosures(tenant.closures);
  const onHoliday = closures.some((c) => c.from <= today && today <= c.to);
  const open = openStatus(parseHours(tenant.opening_hours), tenant.timezone, new Date());
  const now = onHoliday
    ? 'Fermé (congés)'
    : !open.hasHours
      ? 'Horaires à remplir'
      : open.isOpen
        ? `Ouvert jusqu’à ${open.closesAt}`
        : open.next
          ? `Fermé · ouvre ${open.next.dayOffset === 0 ? 'à' : `${DAY_FR[open.next.day]} à`} ${open.next.time}`
          : 'Fermé';

  const live = tenant.status === 'live';
  const screenOk = isRecent(tenant.service_last_seen_at, SCREEN_SILENCE_MS);
  const todo = <TodoList checks={checks} live={live} slug={slug} operator />;

  const state: { label: string; value: string; tone: Tone; href: string }[] = [
    { label: 'Site', value: live ? 'En ligne' : 'Hors ligne', tone: live ? 'ok' : 'warn', href: `${base}/mise-en-ligne` },
    { label: 'Commandes', value: !live ? 'Fermées' : tenant.ordering_enabled ? 'Ouvertes' : 'En pause', tone: live && tenant.ordering_enabled ? 'ok' : 'warn', href: `${base}/orders` },
    { label: 'En ce moment', value: now, tone: 'neutral', href: `${base}/settings` },
    {
      label: 'Écran de service',
      value: screenOk ? 'Connecté' : tenant.service_last_seen_at ? `Éteint · vu ${ago(tenant.service_last_seen_at)}` : 'Jamais ouvert',
      tone: screenOk ? 'ok' : live ? 'warn' : 'neutral',
      href: `/service/${slug}`,
    },
  ];

  return (
    <>
      <PageHeader title="Vue d’ensemble" />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {state.map((s) => (
          <Link key={s.label} href={s.href} className="rounded-card border border-line bg-surface p-4 transition hover:border-ink/30">
            <p className="text-sm font-semibold text-muted">{s.label}</p>
            <p className={cn('mt-1 text-lg font-extrabold leading-snug', s.tone === 'ok' && 'text-ok', s.tone === 'warn' && 'text-warn')}>{s.value}</p>
          </Link>
        ))}
      </div>

      {!live && todo}

      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold">Aujourd’hui</h2>
        <Link href={`${base}/service-report`} className="inline-flex items-center gap-1.5 text-sm font-bold text-accent hover:underline">
          Tous les chiffres
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      <MoneyCards
        total={{ orders: day.orders, cents: day.revenue }}
        online={{ orders: stats.today.online.orders, cents: stats.today.online.revenue }}
        counter={{ orders: stats.today.counter.orders, cents: stats.today.counter.revenue }}
      />

      {live && todo}
    </>
  );
}
