import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { computeSlots, SCHEDULE_HORIZON_MINUTES, type Slot } from '@/lib/schedule';
import type { PublicTenant } from './tenant';

/** Les créneaux réservables en ce moment pour un snack (avec le nombre de commandes déjà prises sur chacun). */
export async function getSlots(
  tenant: Pick<PublicTenant, 'id' | 'timezone' | 'openingHours' | 'closures' | 'settings'>,
  now: Date = new Date(),
): Promise<Slot[]> {
  if (!tenant.settings.scheduleEnabled) return [];
  const { data } = await createSupabaseAdminClient()
    .from('orders')
    .select('scheduled_for')
    .eq('tenant_id', tenant.id)
    .not('scheduled_for', 'is', null)
    .gte('scheduled_for', now.toISOString())
    .lte('scheduled_for', new Date(now.getTime() + (SCHEDULE_HORIZON_MINUTES + 60) * 60_000).toISOString())
    .not('status', 'in', '(cancelled,expired)');
  const usage: Record<string, number> = {};
  for (const row of data ?? []) {
    const iso = new Date(row.scheduled_for!).toISOString();
    usage[iso] = (usage[iso] ?? 0) + 1;
  }
  return computeSlots({
    now,
    timeZone: tenant.timezone,
    hours: tenant.openingHours,
    closures: tenant.closures,
    slotMinutes: tenant.settings.scheduleSlotMinutes,
    minLeadMinutes: tenant.settings.scheduleMinLeadMinutes,
    capacity: tenant.settings.scheduleCapacity,
    usage,
  });
}
