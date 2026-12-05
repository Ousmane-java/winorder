import { connection } from 'next/server';
import type Stripe from 'stripe';
import { audit } from '@/lib/audit';
import { notifyPaymentBlocked } from '@/lib/email/events';
import { settle } from '@/lib/payments/orders';
import { verifyWebhook } from '@/lib/payments/stripe';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/**
 * Stripe prévient ici quand un paiement aboutit, même si le client a fermé son navigateur.
 * Chaque appel est vérifié par signature ; le traitement est idempotent (rejouer un événement ne change rien).
 */
export async function POST(request: Request) {
  await connection();
  const raw = await request.text();
  let event: Stripe.Event;
  try {
    event = verifyWebhook(raw, request.headers.get('stripe-signature'));
  } catch {
    return Response.json({ error: 'signature' }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  await audit({ action: 'stripe.webhook', details: { type: event.type } });
  try {
    if (event.type === 'payment_intent.succeeded') {
      const intent = event.data.object;
      const orderId = intent.metadata?.order_id;
      if (orderId) {
        const { data: order } = await admin
          .from('orders')
          .select('id, tenant_id, number, status, payment_method, payment_status, payment_provider, payment_intent_id, total_cents, created_at')
          .eq('id', orderId)
          .maybeSingle();
        if (order) await settle(order, intent.id, intent.amount_received || intent.amount);
      }
    } else if (event.type === 'payment_intent.payment_failed') {
      const orderId = event.data.object.metadata?.order_id;
      const tenantId = event.data.object.metadata?.tenant_id;
      if (orderId && tenantId) await admin.from('order_events').insert({ order_id: orderId, tenant_id: tenantId, type: 'payment_failed' });
    } else if (event.type === 'account.updated') {
      const account = event.data.object;
      const enabled = Boolean(account.charges_enabled);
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
  } catch (e) {
    console.error('stripe webhook', event.type, e instanceof Error ? e.message : e);
    // 500 : Stripe réessaiera automatiquement
    return Response.json({ error: 'handler' }, { status: 500 });
  }
  return Response.json({ received: true });
}
