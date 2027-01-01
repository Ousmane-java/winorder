import Link from 'next/link';
import { ArrowRight, Megaphone, Palette, Plug, QrCode, Scale, Settings, Tag, Users, UtensilsCrossed } from 'lucide-react';
import { loadTenantDetail } from '@/lib/data/platform';
import { loadStats } from '@/lib/data/stats';
import { isStripeReady } from '@/lib/data/stripe-ready';
import { parseHours, toPublicTenant, type TenantRow } from '@/lib/data/tenant';
import { shareUrl } from '@/lib/domains/public-url';
import { runGoLiveChecks } from '@/lib/golive';
import { onlineProvider } from '@/lib/payments/config';
import { DAY_KEYS, SCREEN_SILENCE_MS, openStatus, parseClosures, todayIn } from '@/lib/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { GoLivePanel } from '@/components/golive/golive-panel';
import { ago, isRecent } from '@/components/console/ui';
import { euro } from '@/components/admin/charts';
import { MoneyCards } from '@/components/admin/money-cards';
import { Card, PageHeader, Stat } from '@/components/admin/ui';
import { cn } from '@/lib/utils';

const DAY_FR: Record<(typeof DAY_KEYS)[number], string> = { mon: 'lundi', tue: 'mardi', wed: 'mercredi', thu: 'jeudi', fri: 'vendredi', sat: 'samedi', sun: 'dimanche' };

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

type Tone = 'ok' | 'warn' | 'neutral';

/**
 * Accueil d’un snack quand c’est Winorder qui l’ouvre : son état, ses chiffres, ce qu’il reste à faire et chaque réglage.
 * Winorder voit tout ; annuler, rembourser et exporter les commandes restent au gérant.
 */
export async function OperatorOverview({ tenant }: { tenant: TenantRow }) {
  const admin = createSupabaseAdminClient();
  const { slug } = tenant;
  const base = `/admin/${slug}`;
  const today = todayIn(tenant.timezone);

  const [detail, checks, unavailable, promos, stripeReady, url, stats] = await Promise.all([
    loadTenantDetail(tenant.id),
    runGoLiveChecks(admin, tenant.id),
    admin.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id).eq('is_available', false),
    admin.from('promo_codes').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id).eq('active', true).or(`ends_on.is.null,ends_on.gte.${today}`),
    isStripeReady(tenant.id),
    shareUrl(slug, 'fr'),
    loadStats(tenant.id, tenant.timezone, 30),
  ]);
  const day = stats.days[stats.days.length - 1]!;
  const week = stats.days.slice(-7).reduce((sum, d) => ({ orders: sum.orders + d.orders, cents: sum.cents + d.revenue }), { orders: 0, cents: 0 });
  const orderCount = (n: number) => plural(n, 'commande');

  const site = toPublicTenant(tenant);
  const closures = parseClosures(tenant.closures);
  const onHoliday = closures.some((c) => c.from <= today && today <= c.to);
  const nextClosures = closures.filter((c) => c.to >= today).length;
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
  const provider = onlineProvider(tenant.is_demo, stripeReady);
  const online = !tenant.pay_online_enabled ? null : provider === 'stripe' ? 'En ligne prêt' : provider === 'demo' ? 'En ligne simulé (démo)' : 'En ligne à configurer';
  const notice = site.content.notice;
  const noticeShown = Boolean(notice?.text.fr) && (!notice?.until || notice.until >= today);
  const managers = detail.members.filter((m) => m.role === 'manager');
  const staff = detail.members.length - managers.length;
  const legalMissing = checks.filter((c) => c.group === 'legal' && !c.ok).length;
  const todo = checks.some((c) => !c.ok);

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

  const settings: { href: string; icon: typeof Settings; title: string; lines: string[]; warn?: boolean }[] = [
    {
      href: `${base}/catalog`,
      icon: UtensilsCrossed,
      title: 'Produits et choix',
      lines: [`${plural(detail.counts.products, 'produit')} · ${plural(detail.counts.categories, 'catégorie')}`, `Photos : ${detail.counts.photosPct} %${unavailable.count ? ` · ${unavailable.count} en rupture` : ''}`],
      warn: detail.counts.products === 0,
    },
    { href: `${base}/promos`, icon: Tag, title: 'Codes promo', lines: [promos.count ? plural(promos.count, 'code actif') : 'Aucun code actif'] },
    { href: `${base}/site`, icon: Palette, title: 'Apparence et textes', lines: [site.theme.logoUrl ? 'Logo envoyé' : 'Pas encore de logo'], warn: !site.theme.logoUrl },
    {
      href: `${base}/announcements`,
      icon: Megaphone,
      title: 'Annonces',
      lines: [noticeShown ? 'Un message est affiché' : 'Aucun message affiché', nextClosures ? plural(nextClosures, 'fermeture prévue') : 'Aucun congé prévu'],
    },
    { href: `${base}/share`, icon: QrCode, title: 'Partager (QR code)', lines: [url.replace(/^https?:\/\//, '')] },
    {
      href: `${base}/settings`,
      icon: Settings,
      title: 'Horaires et commandes',
      lines: [
        [tenant.accept_takeaway && 'À emporter', tenant.accept_dine_in && 'Sur place'].filter(Boolean).join(' · ') || 'Aucun mode de retrait',
        [tenant.pay_counter_enabled && 'Comptoir', online].filter(Boolean).join(' · ') || 'Aucun moyen de paiement',
      ],
    },
    {
      href: `${base}/team`,
      icon: Users,
      title: 'Équipe et comptes',
      lines: [
        `${plural(managers.length, 'gérant')} · ${plural(staff, 'employé')}`,
        managers.length === 0 ? 'Personne ne peut gérer ce snack' : managers.some((m) => m.lastSignInAt) ? 'Le gérant s’est déjà connecté' : 'Le gérant ne s’est jamais connecté',
      ],
      warn: managers.length === 0,
    },
    { href: `${base}/connections`, icon: Plug, title: 'Paiement et domaine', lines: [stripeReady ? 'Compte Stripe prêt' : 'Stripe non relié'], warn: tenant.pay_online_enabled && !provider },
    { href: `${base}/legal`, icon: Scale, title: 'Infos légales', lines: [legalMissing ? `${plural(legalMissing, 'point')} à compléter` : 'Complètes'], warn: legalMissing > 0 },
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

      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold">Aujourd’hui</h2>
        <div className="flex items-center gap-4 text-sm font-bold text-accent">
          <Link href={`${base}/orders`} className="hover:underline">Voir les commandes</Link>
          <Link href={`${base}/service-report`} className="inline-flex items-center gap-1.5 hover:underline">
            Tous les chiffres
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
      <MoneyCards
        total={{ orders: day.orders, cents: day.revenue }}
        online={{ orders: stats.today.online.orders, cents: stats.today.online.revenue }}
        counter={{ orders: stats.today.counter.orders, cents: stats.today.counter.revenue }}
      />
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat label="7 derniers jours" value={euro(week.cents)} hint={orderCount(week.orders)} />
        <Stat label="30 derniers jours" value={euro(stats.totals.revenue)} hint={orderCount(stats.totals.orders)} />
        <Stat label="Panier moyen" value={euro(stats.totals.average)} hint="sur 30 jours" />
      </div>

      {todo && (
        <Card title={live ? 'À faire' : 'Avant la mise en ligne'} className="mb-6">
          <GoLivePanel results={checks} live={live} showPassed={false} />
        </Card>
      )}

      <h2 className="mb-3 text-lg font-extrabold">Réglages du snack</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {settings.map((s) => (
          <Link key={s.href} href={s.href} className="group flex items-start gap-3 rounded-card border border-line bg-surface p-4 transition hover:border-accent">
            <span className={cn('grid size-10 shrink-0 place-items-center rounded-[12px]', s.warn ? 'bg-warn-soft text-warn' : 'bg-accent-soft text-accent')}>
              <s.icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{s.title}</span>
              {s.lines.map((l) => (
                <span key={l} className="block truncate text-sm text-muted">{l}</span>
              ))}
            </span>
            <ArrowRight className="mt-1 size-4 shrink-0 text-muted transition group-hover:translate-x-0.5" aria-hidden />
          </Link>
        ))}
      </div>

    </>
  );
}
