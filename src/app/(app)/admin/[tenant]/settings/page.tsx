import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireAccess } from '@/lib/auth';
import { paymentsMode } from '@/lib/payments/config';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { parseDeliveryLinks } from '@/lib/data/delivery';
import { parseHours } from '@/lib/data/tenant';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { SettingsForm } from '@/components/admin/settings-form';
import { PaymentsCard } from '@/components/admin/payments-card';
import { OrderFlowSettings } from '@/components/admin/order-flow-settings';
import { NotificationSettingsSection } from '@/components/admin/notification-settings-section';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Réglages' };

export default function SettingsPage(props: PageProps<'/admin/[tenant]/settings'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings params={props.params} />
    </Suspense>
  );
}

async function Settings({ params }: Pick<PageProps<'/admin/[tenant]/settings'>, 'params'>) {
  const { tenant: slug } = await params;
  const { tenant: t, role } = await requireAccess(slug, 'manager');
  const mode = paymentsMode();
  const { data: pay } = await createSupabaseAdminClient().from('tenant_payments').select('*').eq('tenant_id', t.id).maybeSingle();
  return (
    <>
      <PageHeader title="Horaires et commandes" />
      <nav aria-label="Aller à" className="sticky top-[65px] z-20 -mx-4 mb-4 flex gap-2 overflow-x-auto bg-bg/95 px-4 py-2 backdrop-blur lg:top-0">
        {[
          ['horaires', 'Horaires'],
          ['commandes', 'Commandes'],
          ['creneaux', 'Créneaux et tables'],
          ['paiements', 'Paiements'],
          ['emails', 'E-mails'],
          ['contact', 'Contact'],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="shrink-0 rounded-full border border-line bg-surface px-4 py-2 text-sm font-bold transition hover:border-ink/30">
            {label}
          </a>
        ))}
      </nav>
      <SettingsForm
        slug={slug}
        onlineReady={mode === 'demo' || (mode === 'stripe' && Boolean(pay?.charges_enabled))}
        initial={{
          acceptTakeaway: t.accept_takeaway,
          acceptDineIn: t.accept_dine_in,
          payCounterEnabled: t.pay_counter_enabled,
          payOnlineEnabled: t.pay_online_enabled,
          prepMinutes: t.prep_minutes,
          extraMinutesPerOrder: t.extra_minutes_per_order,
          rushExtraMinutes: t.rush_extra_minutes,
          counterExpiryMinutes: t.counter_expiry_minutes,
          minOrderCents: t.min_order_cents,
          phone: t.phone ?? '',
          address: t.address ?? '',
          mapsUrl: t.maps_url ?? '',
          instagram: t.instagram ?? '',
          openingHours: parseHours(t.opening_hours),
          deliveryLinks: parseDeliveryLinks(t.delivery_links),
        }}
      />
      <div className="mt-6 space-y-6 pb-24">
        <div id="creneaux" className="scroll-mt-32">
        <OrderFlowSettings
          slug={slug}
          initial={{
            scheduleEnabled: t.schedule_enabled,
            preorderEnabled: t.preorder_enabled,
            preorderCounterAllowed: t.preorder_counter_allowed,
            scheduleSlotMinutes: t.schedule_slot_minutes,
            scheduleMinLeadMinutes: t.schedule_min_lead_minutes,
            scheduleCapacity: t.schedule_capacity,
            scheduleReleaseMinutes: t.schedule_release_minutes,
            tableMode: t.table_mode === 'required' || t.table_mode === 'optional' ? t.table_mode : 'off',
            tableCount: t.table_count,
            customerCancelWindowMinutes: t.customer_cancel_window_minutes,
            alertOrangeMinutes: t.alert_orange_minutes,
            alertRedMinutes: t.alert_red_minutes,
          }}
        />
        </div>
        <div id="paiements" className="scroll-mt-32">
      <PaymentsCard
        slug={slug}
        mode={mode}
        isOperator={role === 'operator'}
        stripe={{ accountId: pay?.stripe_account_id ?? '', chargesEnabled: pay?.charges_enabled ?? false, feeBps: role === 'operator' ? (pay?.platform_fee_bps ?? 0) : 0, feeFixedCents: role === 'operator' ? (pay?.platform_fee_fixed_cents ?? 0) : 0 }}
      />
        </div>
        <div id="emails" className="scroll-mt-32">
          <NotificationSettingsSection slug={slug} />
        </div>
        <details className="rounded-card border border-line bg-surface px-5 py-4">
          <summary className="cursor-pointer font-bold">Ce que l’équipe Winorder peut faire sur ton snack</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Configurer ta carte, ton site, tes réglages et tes comptes pour t’aider à démarrer, à ta demande.</li>
            <li>Voir les chiffres d’ensemble, la liste des commandes (numéro, prénom, montant) et l’état de ton écran, pour la facturation, le support et la détection de pannes ou de fraude.</li>
            <li>Ne voit jamais les téléphones de tes clients, n’ouvre pas ton écran de service ni ton espace d’exploitation, et n’agit pas à ta place.</li>
            <li>Chaque action de l’équipe Winorder est inscrite dans un journal.</li>
          </ul>
        </details>
      </div>
    </>
  );
}
