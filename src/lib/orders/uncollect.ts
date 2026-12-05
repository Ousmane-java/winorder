import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

export type UncollectResult = { ok: true; number: number; from: 'preparing' | 'ready' } | { ok: false; error: 'invalid' | 'stale' };

/** Qui peut annuler un encaissement ? Le gérant, et lui seul (ni l'équipe, ni l'opérateur de la plateforme). */
export function mayUncollect(role: 'operator' | 'manager' | 'staff'): boolean {
  return role === 'manager';
}

/**
 * Remet une commande encaissée AU COMPTOIR « à encaisser ».
 * - uniquement comptoir + payée + en préparation ou prête : jamais en ligne (l'argent est chez Stripe), jamais remise, annulée ou expirée ;
 * - le changement est conditionnel (aucune course entre deux appareils) et limité au snack ;
 * - l'événement « uncollected » garde qui l'a fait et quand.
 * Les droits (gérant) sont vérifiés par l'appelant ; l'audit aussi.
 */
export async function uncollectCore(
  admin: SupabaseClient<Database>,
  args: { tenantId: string; orderId: string; userId: string | null },
): Promise<UncollectResult> {
  const { data: order } = await admin
    .from('orders')
    .select('number, status, payment_status, payment_method')
    .eq('id', args.orderId)
    .eq('tenant_id', args.tenantId)
    .maybeSingle();
  if (!order) return { ok: false, error: 'stale' };
  // déjà « à encaisser » (double clic, autre appareil) : la commande a simplement déjà changé
  if (order.status === 'awaiting_payment') return { ok: false, error: 'stale' };
  if (order.payment_method !== 'counter' || order.payment_status !== 'paid') return { ok: false, error: 'invalid' };
  if (order.status !== 'preparing' && order.status !== 'ready') return { ok: false, error: 'invalid' };

  const { data } = await admin
    .from('orders')
    .update({ status: 'awaiting_payment', payment_status: 'unpaid', paid_at: null, ready_at: null })
    .eq('id', args.orderId)
    .eq('tenant_id', args.tenantId)
    .eq('payment_method', 'counter')
    .eq('payment_status', 'paid')
    .eq('status', order.status)
    .select('id');
  if (!data || data.length === 0) return { ok: false, error: 'stale' };
  await admin.from('order_events').insert({ order_id: args.orderId, tenant_id: args.tenantId, type: 'uncollected', user_id: args.userId });
  return { ok: true, number: order.number, from: order.status };
}
