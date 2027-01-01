import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { computePreorderSlots, computeSlots, preorderPayments, PREORDER_HORIZON_DAYS, SCHEDULE_HORIZON_MINUTES, type Slot, type SlotInput } from '@/lib/schedule';
import { activeClosure, openStatus } from '@/lib/service';
import { expireStaleOnlineOrders } from '@/lib/payments/orders';
import type { PublicTenant } from './tenant';

type SlotTenant = Pick<PublicTenant, 'id' | 'timezone' | 'openingHours' | 'closures' | 'settings'>;

/** Commandes actives par début de créneau, sur les prochaines minutes. */
async function slotUsage(tenantId: string, now: Date, minutes: number): Promise<Record<string, number>> {
  // un paiement abandonné ne garde pas sa place dans un créneau, même la nuit quand aucun écran n’est ouvert
  await expireStaleOnlineOrders(tenantId);
  const { data } = await createSupabaseAdminClient()
    .from('orders')
    .select('scheduled_for')
    .eq('tenant_id', tenantId)
    .not('scheduled_for', 'is', null)
    .gte('scheduled_for', now.toISOString())
    .lte('scheduled_for', new Date(now.getTime() + minutes * 60_000).toISOString())
    .not('status', 'in', '(cancelled,expired)');
  const usage: Record<string, number> = {};
  for (const row of data ?? []) {
    const iso = new Date(row.scheduled_for!).toISOString();
    usage[iso] = (usage[iso] ?? 0) + 1;
  }
  return usage;
}

function slotInput(tenant: SlotTenant, now: Date, usage: Record<string, number>): SlotInput {
  return {
    now,
    timeZone: tenant.timezone,
    hours: tenant.openingHours,
    closures: tenant.closures,
    slotMinutes: tenant.settings.scheduleSlotMinutes,
    minLeadMinutes: tenant.settings.scheduleMinLeadMinutes,
    capacity: tenant.settings.scheduleCapacity,
    usage,
  };
}

/** Le snack est-il fermé à cet instant (hors horaires ou fermeture exceptionnelle) ? */
export const isClosedAt = (tenant: SlotTenant, now: Date) =>
  Boolean(activeClosure(tenant.closures, tenant.timezone, now)) || !openStatus(tenant.openingHours, tenant.timezone, now).isOpen;

/** Snack ouvert : les créneaux « pour plus tard » d'aujourd'hui (avec le nombre de commandes déjà prises sur chacun). */
export async function getSlots(tenant: SlotTenant, now: Date = new Date()): Promise<Slot[]> {
  if (!tenant.settings.scheduleEnabled) return [];
  return computeSlots(slotInput(tenant, now, await slotUsage(tenant.id, now, SCHEDULE_HORIZON_MINUTES + 60)));
}

/** Snack fermé : les créneaux de son prochain jour d'ouverture, s'il accepte les commandes à l'avance. */
export async function getPreorderSlots(tenant: SlotTenant, now: Date = new Date()): Promise<Slot[]> {
  if (!preorderPayments(tenant.settings)) return [];
  return computePreorderSlots(slotInput(tenant, now, await slotUsage(tenant.id, now, (PREORDER_HORIZON_DAYS + 1) * 24 * 60)));
}
