import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BarChart3, Check, Download, ExternalLink, FileSignature, FileUp, MonitorSmartphone, Palette, Plug, Rocket, Scale, Settings, UtensilsCrossed, Users } from 'lucide-react';
import { loadAlerts, loadAudit, loadTenantDetail, loadTenantSummaries, loadTickets } from '@/lib/data/platform';
import { parseDeliveryLinks, platformName } from '@/lib/data/delivery';
import { parseHours } from '@/lib/data/tenant';
import { parseTheme } from '@/lib/theme';
import { DAY_KEYS, SCREEN_SILENCE_MS } from '@/lib/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { runGoLiveChecks, summarizeGoLive } from '@/lib/golive';
import { getOnboarding, loadStatusHistory } from '@/lib/onboarding/service';
import { STATE_INFO, stateLabel } from '@/lib/onboarding/states';
import { STEP_INFO, WIZARD_STEPS } from '@/lib/onboarding/wizard';
import { feeLabel } from '@/lib/payments/fee';
import { GoLivePanel } from '@/components/golive/golive-panel';
import { buttonClasses } from '@/components/ui/button';
import { Badge } from '@/components/ui/field';
import { euro } from '@/components/admin/charts';
import { Card, PageHeader, PageSkeleton, Stat } from '@/components/admin/ui';
import { LiveRefresh } from '@/components/console/live';
import { SnackControls } from '@/components/console/snack-controls';
import { ResendInvite } from '@/components/console/invite-box';
import { AlertList, TenantStatus, ago, isRecent } from '@/components/console/ui';
import { BILLING_STATUS } from '@/components/console/snack-table';
import { auditLabel } from '@/lib/audit-labels';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Fiche snack' };

export default function SnackPage(props: PageProps<'/console/snacks/[slug]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Snack params={props.params} />
    </Suspense>
  );
}

async function Snack({ params }: Pick<PageProps<'/console/snacks/[slug]'>, 'params'>) {
  await connection();
  const { slug } = await params;
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin.from('tenants').select('*').eq('slug', slug).maybeSingle();
  if (!row) notFound();

  const [summaries, goLive, alerts, tickets, audit, detail, onboarding, history] = await Promise.all([
    loadTenantSummaries(),
    runGoLiveChecks(admin, row.id),
    loadAlerts(),
    loadTickets({ tenantId: row.id, status: 'open' }),
    loadAudit({ tenant: slug, limit: 15 }),
    loadTenantDetail(row.id),
    getOnboarding(admin, row.id),
    loadStatusHistory(admin, row.id, 15),
  ]);
  const s = summaries.find((t) => t.id === row.id)!;
  const hours = parseHours(row.opening_hours);
  const links = parseDeliveryLinks(row.delivery_links);
  const theme = parseTheme(row.theme);
  const pauseText = row.pause_message && typeof row.pause_message === 'object' ? ((row.pause_message as { fr?: string }).fr ?? null) : null;
  const screenOk = isRecent(row.service_last_seen_at, SCREEN_SILENCE_MS);
  const goLiveSummary = summarizeGoLive(goLive);
  const live = row.status === 'live';
  // un snack en ligne avec des points bloquants les voit dans « À corriger » : on ne répète pas l’alerte Stripe
  const mine = alerts.filter((a) => a.tenantSlug === slug && !(live && !goLiveSummary.ready && a.id.startsWith('stripe-')));
  const resumable = (row.status === 'draft' || row.status === 'configuring') && onboarding && onboarding.currentStep !== 'done';
  return (
    <>
      <PageHeader
        title={row.name}
        description={`/${row.slug} · créé ${ago(row.created_at)}${row.is_demo ? ' · snack de démonstration' : ''}`}
        actions={
          <>
            <LiveRefresh seconds={20} />
            <Link href={`/admin/${slug}/service-report`} className={buttonClasses('secondary', 'sm')}><BarChart3 className="size-4" aria-hidden />Chiffres</Link>
            <Link href={`/service/${slug}`} className={buttonClasses('primary', 'sm')}><MonitorSmartphone className="size-4" aria-hidden />Lancer le service</Link>
            {resumable && <Link href={`/console/snacks/new?slug=${slug}`} className={buttonClasses('primary', 'sm')}>Continuer la création</Link>}
            <a href={`/fr/${slug}`} target="_blank" rel="noopener noreferrer" className={buttonClasses('secondary', 'sm')}><ExternalLink className="size-4" aria-hidden />Site</a>
            {!row.is_demo && <Link href={`/console/contracts/new?snack=${slug}`} className={buttonClasses('secondary', 'sm')}><FileSignature className="size-4" aria-hidden />Contrat</Link>}
            <a href={`/console/snacks/${slug}/export`} className={buttonClasses('secondary', 'sm')}><Download className="size-4" aria-hidden />Exporter</a>
          </>
        }
      />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <TenantStatus status={row.status} />
        {row.status === 'live' && !row.ordering_enabled && <Badge tone="warn">Commandes en pause</Badge>}
        {row.status === 'live' && (screenOk ? <Badge tone="ok">Écran de service connecté</Badge> : <Badge tone="danger">Écran déconnecté · {row.service_last_seen_at ? ago(row.service_last_seen_at) : 'jamais ouvert'}</Badge>)}
        <Badge tone={!row.pay_online_enabled || s.simulatedPayment ? 'neutral' : s.chargesEnabled ? 'ok' : 'warn'}>{!row.pay_online_enabled ? 'Paiement au comptoir seulement' : s.simulatedPayment ? 'Paiement simulé (démo)' : s.chargesEnabled ? 'Paiement en ligne prêt' : 'Paiement en ligne à configurer'}</Badge>
        <Badge tone="neutral">{detail.members.length} compte(s) rattaché(s)</Badge>
      </div>

      <Card
        title="Configurer ce snack"
                className="mb-6"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [`/admin/${slug}/catalog`, 'Carte et prix', UtensilsCrossed],
            [`/admin/${slug}/site`, 'Apparence et textes', Palette],
            [`/admin/${slug}/settings`, 'Horaires et paiement', Settings],
            [`/admin/${slug}/team`, 'Comptes (gérant, équipe)', Users],
            [`/admin/${slug}/legal`, 'Infos légales', Scale],
            [`/admin/${slug}/connections`, 'Stripe et domaine', Plug],
            [`/admin/${slug}/mise-en-ligne`, 'Mise en ligne', Rocket],
            [`/console/snacks/${slug}/import`, 'Importer la carte (CSV)', FileUp],
          ].map(([href, label, Icon]) => {
            const I = Icon as typeof Settings;
            return (
              <Link key={href as string} href={href as string} className="flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3.5 text-[15px] font-bold transition hover:border-accent hover:text-accent">
                <I className="size-5 shrink-0" aria-hidden />
                {label as string}
              </Link>
            );
          })}
        </div>
      </Card>

      {!row.ordering_enabled && (
        <p className="mb-6 rounded-card border border-warn/40 bg-warn-soft px-4 py-3.5 text-[15px] text-warn">
          <strong>Commandes en pause.</strong> {pauseText ? 'Message vu par les clients : « ' + pauseText + ' »' : 'Aucun message : les clients voient le texte par défaut.'}
        </p>
      )}

      {mine.length > 0 && (
        <section className="mb-6" aria-label="Problèmes de ce snack">
          <h2 className="mb-3 text-base font-bold">Problèmes en cours</h2>
          <AlertList alerts={mine} empty={false} />
        </section>
      )}

      {(!live || !goLiveSummary.ready) && (
        <div className="mb-6">
          <Card title={live ? 'À corriger' : 'Prêt à publier ?'}>
            <GoLivePanel results={goLive} live={live} />
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat label="Abonnement" value={detail.billing && detail.billing.status !== 'none' ? euro(detail.billing.monthlyCents + detail.billing.marketingCents) : '—'} hint={detail.billing && detail.billing.status !== 'none' ? `par mois · ${BILLING_STATUS[detail.billing.status]}` : 'non renseigné'} />
        <Stat label="Prochaine échéance" value={detail.billing?.nextBillingAt ? new Date(detail.billing.nextBillingAt).toLocaleDateString('fr-FR') : '—'} />
        <Stat label="Ma commission (30 j)" value={euro(s.feeCents)} hint={`tarif : ${feeLabel(s.feeBps, s.feeFixedCents)}`} />
      </div>

      <Card title="Contrôles" className="mt-6">
        <SnackControls slug={slug} status={row.status} orderingEnabled={row.ordering_enabled} isDemo={row.is_demo} />
      </Card>

      {tickets.length > 0 && (
      <Card title="Messages de ce snack" actions={<Link href="/console/support" className="text-sm font-bold text-accent hover:underline">Support</Link>} className="mt-6" padded={false}>
        <ul className="divide-y divide-line">
          {tickets.map((k) => (
            <li key={k.id}><Link href={`/console/support/${k.id}`} className="flex items-center gap-3 px-5 py-3 text-[14.5px] hover:bg-bg/60"><span className="min-w-0 flex-1 truncate font-semibold">{k.subject}</span>{k.priority === 'urgent' && <Badge tone="danger">Urgent</Badge>}<span className="text-xs text-muted">{ago(k.updatedAt)}</span></Link></li>
          ))}
        </ul>
      </Card>
      )}

      <details className="mt-6 rounded-card border border-line bg-surface">
        <summary className="cursor-pointer select-none px-5 py-4 text-base font-bold">Tous les détails de ce snack</summary>
        <div className="border-t border-line bg-bg/40 p-4">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Mise en place" description={onboarding ? 'Avancement de l’assistant de création.' : 'Créé avant l’assistant : voir les points de contrôle.'}>
          {onboarding ? (
            <ol className="space-y-2.5">
              {WIZARD_STEPS.map((st) => {
                const done = onboarding.completed.includes(st);
                return (
                  <li key={st} className="flex items-start gap-3 text-[14.5px]">
                    <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${done ? 'bg-ok text-white' : 'bg-ink/10 text-muted'}`}>{done && <Check className="size-3" strokeWidth={3} aria-hidden />}</span>
                    <span><strong>{STEP_INFO[st].title}</strong> <span className="text-muted">— {st === 'manager' && onboarding.managerEmail ? `${onboarding.managerEmail}, invité ${ago(onboarding.invitedAt)}${onboarding.invitationCount > 1 ? ` (${onboarding.invitationCount} invitations)` : ''}` : STEP_INFO[st].hint}</span></span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="text-sm text-muted">Aucun suivi d’assistant pour ce snack.</p>
          )}
          {resumable && <p className="mt-4"><Link href={`/console/snacks/new?slug=${slug}`} className="text-sm font-bold text-accent hover:underline">Reprendre l’assistant</Link></p>}
        </Card>
        <Card title="Historique des états" description={`${STATE_INFO[row.status as keyof typeof STATE_INFO]?.hint ?? ''}`} padded={false}>
          <ul className="divide-y divide-line">
            {history.length === 0 && <li className="p-5 text-sm text-muted">Aucun changement d’état enregistré.</li>}
            {history.map((h) => (
              <li key={h.id} className="px-5 py-3 text-[14.5px]">
                <p className="flex flex-wrap items-center gap-x-2">
                  <strong>{h.from ? `${stateLabel(h.from)} → ${stateLabel(h.to)}` : stateLabel(h.to)}</strong>
                  {h.forced && <Badge tone="warn">forcé</Badge>}
                  <span className="ml-auto text-xs text-muted">{h.actorEmail ?? 'système'} · {ago(h.at)}</span>
                </p>
                {h.reason && <p className="text-sm text-muted">{h.reason}</p>}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Identité et contact">
          <dl className="space-y-2.5 text-[14.5px]">
            <Info label="Adresse du site">
              <a href={'/fr/' + slug} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">/fr/{slug}</a> · <a href={'/en/' + slug} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">/en/{slug}</a>
            </Info>
            <Info label="Téléphone">{row.phone ?? <Missing />}</Info>
            <Info label="Adresse">{row.address ?? <Missing />}</Info>
            <Info label="Instagram">{row.instagram ?? <Missing />}</Info>
            <Info label="Plan Google Maps">{row.maps_url ? <a href={row.maps_url} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">Ouvrir</a> : <Missing />}</Info>
            <Info label="Langue par défaut">{row.default_locale === 'en' ? 'Anglais' : 'Français'} · {row.timezone}</Info>
            <Info label="Créé">{new Date(row.created_at).toLocaleDateString('fr-FR')} ({ago(row.created_at)})</Info>
          </dl>
        </Card>
        <Card title="Réglages de commande">
          <dl className="space-y-2.5 text-[14.5px]">
            <Info label="Retrait">{[row.accept_takeaway && 'À emporter', row.accept_dine_in && 'Sur place'].filter(Boolean).join(' · ') || <Missing />}</Info>
            <Info label="Livraison">{links.length > 0 ? links.map(platformName).join(' · ') : 'Aucune plateforme'}</Info>
            <Info label="Paiement">{[row.pay_counter_enabled && 'Comptoir', row.pay_online_enabled && 'En ligne'].filter(Boolean).join(' · ') || <Missing />}</Info>
            <Info label="Préparation">{row.prep_minutes} min + {row.extra_minutes_per_order} min par commande en cours (coup de feu : +{row.rush_extra_minutes} min)</Info>
            <Info label="Commande minimum">{row.min_order_cents > 0 ? euro(row.min_order_cents) : 'Aucun'}</Info>
            <Info label="Expiration au comptoir">{row.counter_expiry_minutes} min</Info>
            <Info label="Paiement en ligne">{detail.payments.account ? (detail.payments.chargesEnabled ? 'Compte Stripe prêt' : 'Compte Stripe incomplet') + ' · …' + detail.payments.account.slice(-4) + ' · commission : ' + feeLabel(detail.payments.feeBps, detail.payments.feeFixedCents) : 'Aucun compte Stripe'}</Info>
          </dl>
        </Card>
        <Card title="Horaires d’ouverture">
          <ul className="space-y-1.5 text-[14.5px]">
            {DAY_KEYS.map((d) => (
              <li key={d} className="flex gap-3">
                <span className="w-24 font-semibold">{DAY_FR[d]}</span>
                <span className="text-muted">{(hours[d] ?? []).length > 0 ? (hours[d] ?? []).map((r) => r[0] + ' → ' + r[1]).join(' · ') : 'Fermé'}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Carte et apparence">
          <dl className="space-y-2.5 text-[14.5px]">
            <Info label="Carte">{detail.counts.products} produits · {detail.counts.categories} catégories · {detail.counts.groups} groupes · {detail.counts.options} options</Info>
            <Info label="Photos">{detail.counts.photosPct} % de la carte a sa vraie photo</Info>
            <Info label="Couleurs">
              <span className="inline-flex items-center gap-1.5">
                {[theme.colors.bg, theme.colors.accent, theme.colors.text].map((c) => <span key={c} className="size-5 rounded-full ring-1 ring-line" style={{ background: c }} title={c} />)}
              </span>
            </Info>
            <Info label="Polices">{theme.fonts.heading} / {theme.fonts.body}</Info>
            <Info label="Logo">{theme.logoUrl ? 'Envoyé' : <Missing />}</Info>
          </dl>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Équipe" description="Comptes rattachés à ce snack." padded={false}>
          <ul className="divide-y divide-line">
            {detail.members.length === 0 && <li className="p-5 text-sm text-muted">Aucun compte : personne ne peut gérer ce snack.</li>}
            {detail.members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-[14.5px]">
                <span className="min-w-0 flex-1 truncate font-semibold">{m.email}</span>
                <Badge tone={m.role === 'manager' ? 'accent' : 'neutral'}>{m.role === 'manager' ? 'Gérant' : 'Équipe'}</Badge>
                {m.banned && <Badge tone="danger">Suspendu</Badge>}
                <span className="w-32 text-right text-xs text-muted">{m.lastSignInAt ? 'connecté ' + ago(m.lastSignInAt) : 'jamais connecté'}</span>
              </li>
            ))}
          </ul>
          {detail.members.some((m) => m.role === 'manager' && !m.lastSignInAt && m.email === onboarding?.managerEmail) && (
            <div className="border-t border-line px-5 py-3">
              <ResendInvite slug={slug} />
            </div>
          )}
          <p className="border-t border-line px-5 py-3 text-sm"><Link href={'/admin/' + slug + '/team'} className="font-bold text-accent hover:underline">Gérer l’équipe</Link></p>
        </Card>
        <Card title="Facturation" actions={<Link href="/console/billing" className="text-sm font-bold text-accent hover:underline">Échéances</Link>}>
          {detail.billing && detail.billing.status !== 'none' ? (
            <dl className="space-y-2.5 text-[14.5px]">
              <Info label="Formule">{detail.billing.plan ?? <Missing />} · {BILLING_STATUS[detail.billing.status]}</Info>
              <Info label="Mise en place">{euro(detail.billing.setupCents)}</Info>
              <Info label="Abonnement">{euro(detail.billing.monthlyCents)} / mois{detail.billing.marketingCents > 0 ? ' + ' + euro(detail.billing.marketingCents) + ' marketing' : ''}</Info>
              <Info label="Prochaine échéance">{detail.billing.nextBillingAt ? new Date(detail.billing.nextBillingAt).toLocaleDateString('fr-FR') : <Missing />}</Info>
              <Info label="Fin de contrat">{detail.billing.contractEnd ? new Date(detail.billing.contractEnd).toLocaleDateString('fr-FR') : <Missing />}</Info>
              {detail.billing.note && <Info label="Note">{detail.billing.note}</Info>}
            </dl>
          ) : (
            <p className="text-sm text-muted">Aucune facturation renseignée pour ce snack. <Link href="/console/billing" className="font-bold text-accent hover:underline">La renseigner</Link></p>
          )}
        </Card>
      </div>

      <Card title="Activité récente de ce snack" actions={<Link href={`/console/journal?tenant=${slug}`} className="text-sm font-bold text-accent hover:underline">Journal complet</Link>} className="mt-6" padded={false}>
        <ul className="divide-y divide-line">
          {audit.length === 0 && <li className="p-5 text-sm text-muted">Aucune activité enregistrée.</li>}
          {audit.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 px-5 py-2.5 text-sm">
              <span className="font-semibold">{auditLabel(a.action)}</span>
              <span className="min-w-0 flex-1 truncate text-muted">{a.actor ?? 'système'}</span>
              <span className="text-xs text-muted">{ago(a.at)}</span>
            </li>
          ))}
        </ul>
      </Card>
        </div>
      </details>
    </>
  );
}

const DAY_FR: Record<string, string> = { mon: 'Lundi', tue: 'Mardi', wed: 'Mercredi', thu: 'Jeudi', fri: 'Vendredi', sat: 'Samedi', sun: 'Dimanche' };

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-3">
      <dt className="w-40 shrink-0 font-semibold text-muted">{label}</dt>
      <dd className="min-w-0 flex-1">{children}</dd>
    </div>
  );
}

function Missing() {
  return <span className="text-warn">Non renseigné</span>;
}
