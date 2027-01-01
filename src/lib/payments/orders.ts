import 'server-only';
import { releasePromoUse } from '@/lib/orders/promo-use';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { ONLINE_PAYMENT_WINDOW_MINUTES, onlineProvider } from './config';
import { isStripeReady } from '@/lib/data/stripe-ready';
import { cancelIntent, createIntent, publishableKey, refundIntent, retrieveIntent } from './stripe';

export type PaymentSession =
  | { provider: 'stripe'; clientSecret: string; publishableKey: string; accountId: string; amountCents: number }
  | { provider: 'demo'; amountCents: number };

export type SyncStatus = 'paid' | 'pending' | 'failed' | 'closed';

type OrderRow = {
  id: string;
  tenant_id: string;
  number: number;
  status: string;
  payment_method: string;
  payment_status: string;
  payment_provider: string | null;
  payment_intent_id: string | null;
  /** passée pendant que le snack était fermé */
  is_preorder: boolean;
  /** compte Stripe du snack sur lequel le paiement a été créé */
  payment_account: string | null;
  total_cents: number;
  created_at: string;
};

const admin = () => createSupabaseAdminClient();

async function loadByToken(token: string): Promise<OrderRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  const { data } = await admin()
    .from('orders')
    .select('id, tenant_id, number, status, payment_method, payment_status, payment_provider, payment_intent_id, payment_account, total_cents, created_at, is_preorder')
    .eq('public_token', token)
    .maybeSingle();
  return data;
}

async function tenantIsDemo(tenantId: string): Promise<boolean> {
  const { data } = await admin().from('tenants').select('is_demo').eq('id', tenantId).maybeSingle();
  return Boolean(data?.is_demo);
}

const isStale = (o: OrderRow) => Date.now() - new Date(o.created_at).getTime() > ONLINE_PAYMENT_WINDOW_MINUTES * 60_000;

/** Prépare la fenêtre de paiement d'une commande (la page peut être rechargée : on retrouve le même paiement). */
export async function preparePayment(token: string): Promise<{ ok: true; session: PaymentSession } | { ok: false; error: 'not_found' | 'closed' | 'unavailable' }> {
  const order = await loadByToken(token);
  if (!order) return { ok: false, error: 'not_found' };
  if (order.payment_method !== 'online' || order.status !== 'awaiting_payment' || order.payment_status !== 'unpaid') {
    return { ok: false, error: 'closed' };
  }
  if (isStale(order)) {
    await expireOnlineOrder(order);
    return { ok: false, error: 'closed' };
  }

  const { data: pay } = await admin().from('tenant_payments').select('*').eq('tenant_id', order.tenant_id).maybeSingle();
  const provider = onlineProvider(await tenantIsDemo(order.tenant_id), Boolean(pay?.stripe_account_id && pay.charges_enabled));
  if (provider === 'demo') return { ok: true, session: { provider: 'demo', amountCents: order.total_cents } };
  if (!provider || !pay?.stripe_account_id) return { ok: false, error: 'unavailable' };

  const accountId = order.payment_account ?? pay.stripe_account_id;
  try {
    const intent = order.payment_intent_id
      ? await retrieveIntent(order.payment_intent_id, accountId)
      : await createIntent({
          orderId: order.id,
          tenantId: order.tenant_id,
          orderNumber: order.number,
          amountCents: order.total_cents,
          accountId,
          feeBps: pay.platform_fee_bps,
          feeFixedCents: pay.platform_fee_fixed_cents,
        });
    if (!order.payment_intent_id) {
      const { error } = await admin()
        .from('orders')
        .update({ payment_intent_id: intent.id, payment_provider: 'stripe', payment_account: accountId, platform_fee_cents: intent.application_fee_amount ?? 0 })
        .eq('id', order.id)
        .is('payment_intent_id', null);
      // sans trace du paiement on ne pourrait pas le rattacher à la commande : on ne le laisse pas payer
      if (error) return { ok: false, error: 'unavailable' };
    }
    if (intent.status === 'succeeded') {
      await settle(order, intent.id, intent.amount_received || intent.amount);
      return { ok: false, error: 'closed' };
    }
    if (intent.status === 'canceled' || !intent.client_secret) return { ok: false, error: 'closed' };
    return {
      ok: true,
      session: { provider: 'stripe', clientSecret: intent.client_secret, publishableKey: publishableKey(), accountId, amountCents: order.total_cents },
    };
  } catch (e) {
    console.error('preparePayment', e instanceof Error ? e.message : e);
    return { ok: false, error: 'unavailable' };
  }
}

/** Marque la commande payée (une seule fois). Si elle est déjà morte (expirée/annulée), rembourse automatiquement. */
export async function settle(order: Pick<OrderRow, 'id' | 'tenant_id' | 'payment_account'>, intentId: string, paidCents: number): Promise<'paid' | 'refunded' | 'noop'> {
  const { data: first } = await admin().rpc('mark_order_paid', { p_order: order.id, p_intent: intentId, p_paid_cents: paidCents });
  if (first) return 'paid';

  const { data: fresh } = await admin().from('orders').select('status, payment_status, payment_method').eq('id', order.id).maybeSingle();
  if (!fresh) return 'noop';
  if (fresh.payment_status === 'paid' || fresh.payment_status === 'refunded') return 'noop';
  // l'argent est arrivé mais la commande est expirée, annulée, ou le montant ne correspond pas : on rembourse
  if (!intentId.startsWith('demo_')) {
    try {
      await refundIntent(intentId, order.payment_account);
    } catch (e) {
      console.error('remboursement automatique impossible', intentId, e instanceof Error ? e.message : e);
      return 'noop';
    }
  }
  // seule une commande morte est marquée « remboursée » ; une commande passée au comptoir continue normalement
  if (fresh.status === 'expired' || fresh.status === 'cancelled') {
    await admin().from('orders').update({ payment_status: 'refunded', payment_intent_id: intentId }).eq('id', order.id).eq('payment_status', 'unpaid');
  }
  await admin().from('order_events').insert({ order_id: order.id, tenant_id: order.tenant_id, type: 'auto_refunded' });
  return 'refunded';
}

/** Interroge Stripe et met la commande à jour (page de retour, ou relance si le webhook tarde). */
export async function syncPayment(token: string): Promise<SyncStatus> {
  const order = await loadByToken(token);
  if (!order || order.payment_method !== 'online') return 'closed';
  if (order.payment_status === 'paid') return 'paid';
  if (order.status !== 'awaiting_payment') {
    // expirée ou annulée, mais l’argent est parti quand même : il est rendu tout de suite
    if (order.payment_status === 'unpaid' && order.payment_intent_id && order.payment_provider === 'stripe') {
      try {
        const late = await retrieveIntent(order.payment_intent_id, order.payment_account);
        if (late.status === 'succeeded') await settle(order, late.id, late.amount_received || late.amount);
      } catch (e) {
        console.error('syncPayment', e instanceof Error ? e.message : e);
      }
    }
    return 'closed';
  }
  if (!order.payment_intent_id || order.payment_provider !== 'stripe') return 'pending';
  try {
    const intent = await retrieveIntent(order.payment_intent_id, order.payment_account);
    if (intent.status === 'succeeded') {
      const result = await settle(order, intent.id, intent.amount_received || intent.amount);
      return result === 'refunded' ? 'closed' : 'paid';
    }
    if (intent.status === 'canceled') return 'closed';
    if (intent.status === 'requires_payment_method' && intent.last_payment_error) return 'failed';
    return 'pending';
  } catch (e) {
    console.error('syncPayment', e instanceof Error ? e.message : e);
    return 'pending';
  }
}

/** Paiement de démonstration : accepté ou refusé selon le numéro de carte de test. Le numéro n'est jamais conservé. */
export async function payDemo(token: string, cardNumber: string): Promise<'paid' | 'declined' | 'invalid' | 'closed'> {
  const order = await loadByToken(token);
  // la fausse carte n’existe que pour un snack de démonstration sans compte Stripe
  if (order && onlineProvider(await tenantIsDemo(order.tenant_id), await isStripeReady(order.tenant_id)) !== 'demo') return 'closed';
  if (!order || order.payment_method !== 'online' || order.status !== 'awaiting_payment' || order.payment_status !== 'unpaid') return 'closed';
  if (isStale(order)) {
    await expireOnlineOrder(order);
    return 'closed';
  }
  const digits = cardNumber.replace(/\D/g, '');
  if (digits === '4000000000000002') return 'declined';
  if (digits !== '4242424242424242') return 'invalid';
  const result = await settle(order, `demo_${order.id}`, order.total_cents);
  return result === 'refunded' ? 'closed' : 'paid';
}

export type ExpiryResult = 'expired' | 'paid' | 'kept';

/** Au-delà, on n’attend plus Stripe : la commande expire même s’il ne répond pas. */
const GIVE_UP_MS = 24 * 3600_000;

/**
 * Une commande à payer en ligne qui n'est pas réglée à temps disparaît, et son paiement est annulé chez Stripe.
 * Le client a pu payer sans revenir sur le site : on demande à Stripe AVANT, et une commande payée part en cuisine.
 * `kept` : Stripe ne permet pas encore de trancher, on réessaiera au prochain passage.
 */
export async function expireOnlineOrder(
  order: Pick<OrderRow, 'id' | 'tenant_id' | 'created_at' | 'payment_intent_id' | 'payment_provider' | 'payment_account'>,
): Promise<ExpiryResult> {
  if (order.payment_intent_id && order.payment_provider === 'stripe') {
    try {
      const intent = await retrieveIntent(order.payment_intent_id, order.payment_account);
      if (intent.status === 'succeeded') {
        const result = await settle(order, intent.id, intent.amount_received || intent.amount);
        if (result !== 'refunded') return result === 'paid' ? 'paid' : 'kept';
      } else if (intent.status === 'processing') {
        return 'kept';
      } else if (intent.status !== 'canceled' && !(await cancelIntent(intent.id, order.payment_account))) {
        return 'kept';
      }
    } catch (e) {
      console.error('expireOnlineOrder', e instanceof Error ? e.message : e);
      if (Date.now() - new Date(order.created_at).getTime() < GIVE_UP_MS) return 'kept';
    }
  }
  const { data } = await admin()
    .from('orders')
    .update({ status: 'expired', cancelled_at: new Date().toISOString() })
    .eq('id', order.id)
    .eq('status', 'awaiting_payment')
    .eq('payment_status', 'unpaid')
    .eq('payment_method', 'online')
    .select('promo_code');
  if (data?.length) await releasePromoUse(admin(), order.tenant_id, data[0]!.promo_code);
  return 'expired';
}

/** Balayage : toutes les commandes en ligne non réglées d'un snack, trop anciennes. */
export async function expireStaleOnlineOrders(tenantId: string) {
  const limit = new Date(Date.now() - ONLINE_PAYMENT_WINDOW_MINUTES * 60_000).toISOString();
  const { data } = await admin()
    .from('orders')
    .select('id, tenant_id, created_at, payment_intent_id, payment_provider, payment_account')
    .eq('tenant_id', tenantId)
    .eq('payment_method', 'online')
    .eq('status', 'awaiting_payment')
    .eq('payment_status', 'unpaid')
    .lt('created_at', limit);
  for (const o of data ?? []) await expireOnlineOrder(o);
}

/** Remboursement d'une commande payée en ligne annulée par le snack. Ne renvoie `true` que si l'argent est bien rendu. */
export async function refundOnlineOrder(orderId: string): Promise<boolean> {
  const { data: o } = await admin()
    .from('orders')
    .select('payment_provider, payment_intent_id, payment_account')
    .eq('id', orderId)
    .maybeSingle();
  if (!o?.payment_intent_id) return false;
  // paiement simulé : rien à rendre chez Stripe
  if (o.payment_provider === 'demo' || o.payment_intent_id.startsWith('demo_')) return true;
  try {
    await refundIntent(o.payment_intent_id, o.payment_account);
    return true;
  } catch (e) {
    console.error('refundOnlineOrder', e instanceof Error ? e.message : e);
    return false;
  }
}

/** Le client renonce à payer en ligne et préfère le comptoir : la commande devient « à encaisser » et le paiement est annulé. */
export async function switchToCounter(token: string): Promise<'ok' | 'closed' | 'unavailable'> {
  const order = await loadByToken(token);
  if (!order || order.payment_method !== 'online' || order.status !== 'awaiting_payment' || order.payment_status !== 'unpaid') return 'closed';
  const { data: tenant } = await admin().from('tenants').select('pay_counter_enabled, preorder_counter_allowed').eq('id', order.tenant_id).maybeSingle();
  if (!tenant?.pay_counter_enabled || (order.is_preorder && !tenant.preorder_counter_allowed)) return 'unavailable';
  // déjà débité (retour de la banque manqué) : la commande part en cuisine, on ne fait pas payer une seconde fois au comptoir
  if (order.payment_intent_id && order.payment_provider === 'stripe') {
    try {
      const intent = await retrieveIntent(order.payment_intent_id, order.payment_account);
      if (intent.status === 'succeeded') await settle(order, intent.id, intent.amount_received || intent.amount);
      if (intent.status === 'succeeded' || intent.status === 'processing') return 'closed';
    } catch (e) {
      console.error('switchToCounter', e instanceof Error ? e.message : e);
      return 'unavailable';
    }
  }
  const { data } = await admin()
    .from('orders')
    .update({ payment_method: 'counter', payment_provider: null })
    .eq('id', order.id)
    .eq('payment_method', 'online')
    .eq('status', 'awaiting_payment')
    .eq('payment_status', 'unpaid')
    .select('id');
  if (!data?.length) return 'closed';
  // le délai d'attente du comptoir repart de zéro
  await admin().from('orders').update({ created_at: new Date().toISOString() }).eq('id', order.id);
  await admin().from('order_events').insert({ order_id: order.id, tenant_id: order.tenant_id, type: 'switched_to_counter' });
  if (order.payment_intent_id && order.payment_provider === 'stripe') await cancelIntent(order.payment_intent_id, order.payment_account);
  return 'ok';
}
