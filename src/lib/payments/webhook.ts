import 'server-only';
import type Stripe from 'stripe';
import { notifyPaymentBlocked } from '@/lib/email/events';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { settle } from './orders';
import { canSell } from './stripe';

/**
 * Traite un événement Stripe dont la signature a DÉJÀ été vérifiée (voir app/api/stripe/webhook).
 *
 * Chaque snack a son propre tableau de bord Stripe et peut y créer des paiements avec les informations qu'il veut.
 * Un événement ne touche donc une commande que si elle attend CE paiement, sur CE compte.
 */
export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  const admin = createSupabaseAdminClient();
  const orderFor = async (intent: Stripe.PaymentIntent) => {
    const orderId = intent.metadata?.order_id;
    if (!orderId || !event.account) return null;
    const { data } = await admin
      .from('orders')
      .select('id, tenant_id, number, status, payment_method, payment_status, payment_provider, payment_intent_id, payment_account, total_cents, created_at, is_preorder')
      .eq('id', orderId)
      .maybeSingle();
    return data && data.payment_account === event.account && data.payment_intent_id === intent.id ? data : null;
  };

  if (event.type === 'payment_intent.succeeded') {
    const intent = event.data.object;
    const order = await orderFor(intent);
    if (order) await settle(order, intent.id, intent.amount_received || intent.amount);
  } else if (event.type === 'payment_intent.payment_failed') {
    const order = await orderFor(event.data.object);
    if (order) await admin.from('order_events').insert({ order_id: order.id, tenant_id: order.tenant_id, type: 'payment_failed' });
  } else if (event.type === 'account.updated') {
    const account = event.data.object;
    // un compte ne parle que de lui-même
    if (event.account !== account.id) return;
    const enabled = canSell(account);
    const { data: row } = await admin
      .from('tenant_payments')
      .update({ charges_enabled: enabled, updated_at: new Date().toISOString() })
      .eq('stripe_account_id', account.id)
      .select('tenant_id')
      .maybeSingle();
    // si Stripe retire le droit d'encaisser, le paiement en ligne se coupe tout seul
    if (row && !enabled) {
      await admin.from('tenants').update({ pay_online_enabled: false }).eq('id', row.tenant_id);
      // les gérants sont prévenus tout de suite (un e-mail par événement Stripe, jamais en double) ; n'échoue jamais le webhook
      await notifyPaymentBlocked(row.tenant_id, 'account_disabled', event.id);
    }
  }
}
