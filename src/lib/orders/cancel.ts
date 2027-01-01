import 'server-only';
import { audit } from '@/lib/audit';
import { onlineCancelOpen } from '@/lib/schedule';
import { releasePromoUse } from '@/lib/orders/promo-use';
import { refundOnlineOrder, syncPayment } from '@/lib/payments/orders';
import { cancelIntent } from '@/lib/payments/stripe';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export type CustomerCancelResult =
  | { ok: true; refunded: boolean }
  | { ok: false; error: 'not_found' | 'too_late' | 'refund_failed' | 'generic' };

type Row = {
  id: string;
  tenant_id: string;
  number: number;
  status: string;
  payment_method: string;
  payment_status: string;
  payment_provider: string | null;
  payment_intent_id: string | null;
  payment_account: string | null;
  paid_at: string | null;
  scheduled_for: string | null;
  promo_code: string | null;
  tenants: { slug: string; customer_cancel_window_minutes: number; schedule_release_minutes: number };
};

/** Le client peut-il encore annuler ? (même règle pour afficher le bouton et pour accepter l'annulation) */
export function canCustomerCancel(order: Pick<Row, 'status' | 'payment_method' | 'payment_status' | 'paid_at' | 'scheduled_for'> & {
  windowMinutes: number;
  releaseMinutes: number;
}, nowMs: number): boolean {
  // pas encore réglée (au comptoir, ou en ligne en attente du paiement) : le client peut renoncer
  if (order.status === 'awaiting_payment' && order.payment_status === 'unpaid') return true;
  // payée EN LIGNE : courte fenêtre après le paiement, ou tant que la commande est « à venir » ; jamais une fois prête
  if (order.status === 'preparing' && order.payment_status === 'paid' && order.payment_method === 'online') {
    return onlineCancelOpen({ paidAt: order.paid_at, scheduledFor: order.scheduled_for, nowMs, windowMinutes: order.windowMinutes, releaseMinutes: order.releaseMinutes });
  }
  return false;
}

/**
 * Annulation par le client, autorisée par le jeton secret de SA commande (jamais par le numéro).
 * Commande payée en ligne : on « réserve » d'abord l'annulation (la cuisine ne la voit plus), puis on rembourse ;
 * si le remboursement échoue, la commande revient exactement comme avant : jamais d'argent rendu pour une commande qui part en cuisine.
 */
export async function cancelOrderByCustomer(token: string): Promise<CustomerCancelResult> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return { ok: false, error: 'not_found' };
  const admin = createSupabaseAdminClient();
  const load = async () => {
    const { data } = await admin
      .from('orders')
      .select('id, tenant_id, number, status, payment_method, payment_status, payment_provider, payment_intent_id, payment_account, paid_at, scheduled_for, promo_code, tenants!inner(slug, customer_cancel_window_minutes, schedule_release_minutes)')
      .eq('public_token', token)
      .maybeSingle();
    return data as unknown as Row | null;
  };
  let order = await load();
  if (!order) return { ok: false, error: 'not_found' };
  // en ligne « pas encore payée » : on vérifie auprès de Stripe avant d’annuler, pour ne jamais garder l’argent d’une commande annulée
  if (order.payment_method === 'online' && order.payment_status === 'unpaid' && order.payment_provider === 'stripe' && order.payment_intent_id) {
    if ((await syncPayment(token)) === 'paid') order = (await load())!;
  }

  if (!canCustomerCancel({ ...order, windowMinutes: order.tenants.customer_cancel_window_minutes, releaseMinutes: order.tenants.schedule_release_minutes }, Date.now())) {
    return { ok: false, error: 'too_late' };
  }

  const paid = order.payment_status === 'paid';
  const now = new Date().toISOString();
  const claim = await admin
    .from('orders')
    .update({ status: 'cancelled', cancelled_at: now, cancelled_by: 'customer' })
    .eq('id', order.id)
    .eq('status', order.status)
    .eq('payment_status', order.payment_status)
    .select('id');
  if (claim.error || !claim.data?.length) return { ok: false, error: 'too_late' };

  if (paid) {
    const refunded = await refundOnlineOrder(order.id);
    if (!refunded) {
      // on remet la commande comme elle était : le gérant la voit à nouveau, le client est prévenu
      await admin.from('orders').update({ status: order.status, cancelled_at: null, cancelled_by: null }).eq('id', order.id).eq('status', 'cancelled');
      await audit({ tenantId: order.tenant_id, tenantSlug: order.tenants.slug, action: 'order.customer_cancel_refund_failed', details: { order: order.id, number: order.number } });
      return { ok: false, error: 'refund_failed' };
    }
    await admin.from('orders').update({ payment_status: 'refunded' }).eq('id', order.id);
  } else if (order.payment_method === 'online' && order.payment_provider === 'stripe' && order.payment_intent_id) {
    await cancelIntent(order.payment_intent_id, order.payment_account);
  }

  await releasePromoUse(admin, order.tenant_id, order.promo_code);
  await admin.from('order_events').insert({ order_id: order.id, tenant_id: order.tenant_id, type: 'cancelled_by_customer' });
  await audit({
    tenantId: order.tenant_id,
    tenantSlug: order.tenants.slug,
    action: 'order.cancelled_by_customer',
    details: { order: order.id, number: order.number, online: order.payment_method === 'online', refunded: paid },
  });
  return { ok: true, refunded: paid };
}
