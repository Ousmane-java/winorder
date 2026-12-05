import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export type KitchenLoad = {
  /** commandes payées et encore en préparation (celles pour plus tard, loin de leur heure, ne comptent pas) */
  queueCount: number;
  /** temps de préparation moyen observé (minutes) sur les dernières commandes, ou null s'il y en a trop peu */
  observedMinutes: number | null;
};

/** Combien de commandes la cuisine a devant elle, et à quelle vitesse elle travaille réellement. */
export async function getKitchenLoad(tenantId: string, releaseMinutes: number): Promise<KitchenLoad> {
  const admin = createSupabaseAdminClient();
  const since = new Date(Date.now() - 3 * 3600_000).toISOString();
  const releaseAt = new Date(Date.now() + releaseMinutes * 60_000).toISOString();
  const [{ data: waiting }, { data: done }] = await Promise.all([
    admin.from('orders').select('id, scheduled_for').eq('tenant_id', tenantId).eq('status', 'preparing').eq('payment_status', 'paid'),
    admin
      .from('orders')
      .select('paid_at, ready_at')
      .eq('tenant_id', tenantId)
      .not('ready_at', 'is', null)
      .not('paid_at', 'is', null)
      .is('scheduled_for', null)
      .gte('ready_at', since)
      .order('ready_at', { ascending: false })
      .limit(30),
  ]);
  const queueCount = (waiting ?? []).filter((o) => !o.scheduled_for || o.scheduled_for <= releaseAt).length;
  const durations = (done ?? [])
    .map((o) => (Date.parse(o.ready_at!) - Date.parse(o.paid_at!)) / 60_000)
    // on ignore les valeurs absurdes (commande oubliée pendant une heure, horloge décalée)
    .filter((m) => m >= 0.5 && m <= 60);
  const observedMinutes = durations.length >= 3 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;
  return { queueCount, observedMinutes };
}
