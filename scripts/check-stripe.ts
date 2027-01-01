/**
 * Vérifications du paiement en ligne avec un FAUX Stripe (aucun appel réseau vers Stripe) : chaque snack est le vendeur.
 * Lancer : npx tsx --conditions=react-server --env-file=.env.local scripts/check-stripe.ts
 * Crée un snack de test (check-stripe), s'en sert, puis le supprime.
 */
import './local-only';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type Stripe from 'stripe';
import type { Database } from '../src/lib/supabase/database.types';
import { parseFilters, searchOrders } from '../src/lib/data/orders-admin';
import { loadOrdersBetween } from '../src/lib/data/service-report';
import { cancelOrderByCustomer } from '../src/lib/orders/cancel';
import { expireStaleOnlineOrders, preparePayment, refundOnlineOrder, switchToCounter, syncPayment } from '../src/lib/payments/orders';
import { feeLabel, platformFee } from '../src/lib/payments/fee';
import { savePaymentSettings } from '../src/lib/payments/settings';
import { canSell, newAccountParams, paysItsOwnFees, setStripeForTests } from '../src/lib/payments/stripe';
import { handleStripeEvent } from '../src/lib/payments/webhook';

process.env.STRIPE_SECRET_KEY = 'sk_test_faux';
process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = 'pk_test_faux';

const admin = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

let passed = 0;
const ok = (name: string) => {
  console.log(`  ✓ ${name}`);
  passed++;
};

/* ------------------------------------------------------------------ faux Stripe */

type Call = { what: string; params?: Record<string, unknown>; account?: string };
const calls: Call[] = [];
const intents = new Map<string, Stripe.PaymentIntent & { account: string }>();
let n = 0;
const fake = {
  paymentIntents: {
    create: async (params: Stripe.PaymentIntentCreateParams, options: Stripe.RequestOptions) => {
      calls.push({ what: 'create', params: params as unknown as Record<string, unknown>, account: options.stripeAccount });
      const id = `pi_test_${Date.now()}_${n++}`;
      const intent = { id, amount: params.amount, amount_received: 0, status: 'requires_payment_method', client_secret: `${id}_secret`, application_fee_amount: params.application_fee_amount ?? null, metadata: params.metadata, account: options.stripeAccount! };
      intents.set(id, intent as unknown as Stripe.PaymentIntent & { account: string });
      return intent;
    },
    // comme Stripe : un paiement n'existe que sur le compte où il a été créé
    retrieve: async (id: string, _params: unknown, options: Stripe.RequestOptions) => {
      calls.push({ what: 'retrieve', account: options.stripeAccount });
      const intent = intents.get(id);
      if (!intent || intent.account !== options.stripeAccount) throw new Error('No such payment_intent');
      return intent;
    },
    cancel: async (id: string, _params: unknown, options: Stripe.RequestOptions) => {
      calls.push({ what: 'cancel', account: options.stripeAccount });
      return intents.get(id);
    },
  },
  refunds: {
    create: async (params: Stripe.RefundCreateParams, options: Stripe.RequestOptions) => {
      calls.push({ what: 'refund', params: params as unknown as Record<string, unknown>, account: options.stripeAccount });
      return { id: `re_${n++}` };
    },
  },
};
const last = (what: string) => calls.filter((c) => c.what === what).at(-1);

/* ------------------------------------------------------------------ vérifications */

async function main() {
  console.log('Compte du restaurant');
  const params = newAccountParams({ id: 't', slug: 's', name: 'Restaurant' });
  assert.equal(params.type, undefined);
  assert.deepEqual(params.controller, { fees: { payer: 'account' }, losses: { payments: 'stripe' }, requirement_collection: 'stripe', stripe_dashboard: { type: 'full' } });
  ok('le restaurant paie ses frais de carte, Stripe porte les soldes négatifs, il a son tableau de bord');
  const acct = (payer: string, charges_enabled: boolean) => ({ controller: { fees: { payer } }, charges_enabled }) as unknown as Stripe.Account;
  assert.deepEqual([paysItsOwnFees(acct('account', true)), canSell(acct('account', true)), canSell(acct('application_express', true)), canSell(acct('account', false))], [true, true, false, false]);
  ok('un compte qui ferait payer les frais à Winorder, ou pas encore prêt, ne peut pas encaisser');

  console.log('Commission');
  assert.deepEqual([platformFee(1000, 0, 100), platformFee(1000, 200, 0), platformFee(1000, 200, 100), platformFee(80, 0, 100), platformFee(1000, 0, 0)], [100, 20, 120, 79, 0]);
  assert.deepEqual([feeLabel(0, 100), feeLabel(500, 0), feeLabel(0, 0)], ['1,00 € par commande', '5 %', 'aucune']);
  ok('montant fixe, pourcentage ou les deux, jamais plus que le paiement');

  console.log('Paiement d’une commande (base locale)');
  setStripeForTests(fake as unknown as Stripe);
  await admin.from('tenants').delete().eq('slug', 'check-stripe');
  const { data: tenant, error } = await admin.from('tenants').insert({ slug: 'check-stripe', name: 'Test Stripe', status: 'live', pay_counter_enabled: true, pay_online_enabled: true }).select('id').single();
  assert.ok(!error, error?.message);
  const id = tenant!.id;
  const account = `acct_test${Date.now()}`;
  try {
    const fresh = (await admin.from('tenant_payments').select('platform_fee_fixed_cents, platform_fee_bps, stripe_account_id').eq('tenant_id', id).single()).data!;
    assert.deepEqual(fresh, { platform_fee_fixed_cents: 50, platform_fee_bps: 0, stripe_account_id: null });
    ok('un nouveau restaurant démarre à 0,50 € par commande, sans compte Stripe');
    await admin.from('tenant_payments').upsert({ tenant_id: id, stripe_account_id: account, charges_enabled: true, platform_fee_bps: 200, platform_fee_fixed_cents: 100 });
    let number = 0;
    const order = async () => {
      number += 1;
      const { data, error: e } = await admin
        .from('orders')
        .insert({ tenant_id: id, business_date: '2026-11-24', number, customer_name: 'Test', dining_mode: 'takeaway', payment_method: 'online', payment_status: 'unpaid', status: 'awaiting_payment', subtotal_cents: 1000, total_cents: 1000 })
        .select('id, public_token')
        .single();
      assert.ok(!e, e?.message);
      return data!;
    };
    const row = async (orderId: string) => (await admin.from('orders').select('status, payment_status, payment_method, payment_intent_id, payment_account, paid_at').eq('id', orderId).single()).data!;

    const a = await order();
    const prepared = await preparePayment(a.public_token);
    assert.ok(prepared.ok && prepared.session.provider === 'stripe');
    assert.equal(prepared.ok && prepared.session.provider === 'stripe' && prepared.session.accountId, account);
    const created = last('create')!;
    assert.equal(created.account, account);
    assert.equal(created.params!.application_fee_amount, 120);
    assert.deepEqual(created.params!.allowed_payment_method_types, ['card']);
    assert.equal(created.params!.payment_method_types, undefined);
    assert.equal(created.params!.transfer_data, undefined);
    assert.equal(created.params!.on_behalf_of, undefined);
    assert.equal((await row(a.id)).payment_account, account);
    ok('le paiement est créé sur le compte du restaurant (vendeur), avec la seule commission pour Winorder');

    // le snack change de compte : un paiement déjà créé reste suivi sur son compte d'origine
    await admin.from('tenant_payments').update({ stripe_account_id: `${account}b` }).eq('tenant_id', id);
    await preparePayment(a.public_token);
    assert.equal(last('retrieve')!.account, account);
    assert.equal(await syncPayment(a.public_token), 'pending');
    await admin.from('tenant_payments').update({ stripe_account_id: account }).eq('tenant_id', id);
    ok('page rechargée : on retrouve le même paiement, sur le même compte');

    const intentId = (await row(a.id)).payment_intent_id!;
    const event = (over: Partial<{ account: string; intent: string; amount: number; order: string }> = {}) =>
      ({
        id: `evt_${n++}`,
        type: 'payment_intent.succeeded',
        account: over.account ?? account,
        data: { object: { id: over.intent ?? intentId, amount: over.amount ?? 1000, amount_received: over.amount ?? 1000, metadata: { order_id: over.order ?? a.id } } },
      }) as unknown as Stripe.Event;
    await handleStripeEvent(event({ account: 'acct_un_autre_snack' }));
    await handleStripeEvent(event({ intent: 'pi_fabrique_a_la_main' }));
    await handleStripeEvent({ ...event(), account: undefined } as Stripe.Event);
    assert.equal((await row(a.id)).payment_status, 'unpaid');
    ok('un paiement venu d’un autre compte, fabriqué à la main ou sans compte ne valide jamais une commande');
    await handleStripeEvent(event());
    await handleStripeEvent(event()); // rejoué par Stripe : rien ne change
    const commission = async () => {
      const { data } = await admin.rpc('platform_tenant_activity', { p_from: '2026-11-24', p_to: '2026-11-24' });
      return Number(data!.find((r) => r.tenant_id === id)!.commission_cents);
    };
    const paid = await row(a.id);
    assert.deepEqual([paid.status, paid.payment_status], ['preparing', 'paid']);
    assert.ok(paid.paid_at);
    ok('le bon paiement envoie la commande en cuisine, une seule fois');
    assert.equal(await commission(), 120);
    ok('la console compte la commission réellement demandée à Stripe');

    assert.equal(await refundOnlineOrder(a.id), true);
    const refund = last('refund')!;
    assert.equal(refund.account, account);
    assert.deepEqual(refund.params, { payment_intent: intentId, refund_application_fee: true });
    await admin.from('orders').update({ payment_status: 'refunded' }).eq('id', a.id);
    assert.equal(await commission(), 0);
    ok('remboursement fait sur le compte du restaurant, commission rendue et retirée du total');

    const b = await order();
    await preparePayment(b.public_token);
    assert.equal(await switchToCounter(b.public_token), 'ok');
    assert.equal(last('cancel')!.account, account);
    const counter = await row(b.id);
    assert.deepEqual([counter.payment_method, counter.status, counter.payment_status], ['counter', 'awaiting_payment', 'unpaid']);
    await handleStripeEvent(event({ intent: counter.payment_intent_id!, order: b.id })); // l'argent arrive quand même
    assert.equal(last('refund')!.account, account);
    assert.deepEqual([(await row(b.id)).status, (await row(b.id)).payment_status], ['awaiting_payment', 'unpaid']);
    ok('passée au comptoir puis payée quand même : remboursée d’office, la commande attend toujours « Encaisser »');

    console.log('Paiements non terminés');
    const list = async () => (await searchOrders({ id, timezone: 'Europe/Paris' }, parseFilters({ range: 'all' }))).rows.map((o) => o.id);
    const age = (orderId: string) => admin.from('orders').update({ created_at: new Date(Date.now() - 20 * 60_000).toISOString() }).eq('id', orderId);
    const { error: promoError } = await admin.from('promo_codes').insert({ tenant_id: id, code: 'UNE', kind: 'percent', value: 10, max_uses: 1, uses_count: 1 });
    assert.ok(!promoError, promoError?.message);
    const uses = async () => (await admin.from('promo_codes').select('uses_count').eq('tenant_id', id).eq('code', 'UNE').single()).data!.uses_count;

    const c = await order();
    await admin.from('orders').update({ promo_code: 'UNE' }).eq('id', c.id);
    await preparePayment(c.public_token);
    assert.ok(!(await list()).includes(c.id));
    const report = await loadOrdersBetween(id, '2026-11-24', '2026-11-24', false);
    assert.ok(!report.some((o) => o.id === c.id));
    ok('paiement ouvert mais pas terminé : le restaurant ne voit la commande ni dans la liste ni dans les chiffres');

    await age(c.id);
    await expireStaleOnlineOrders(id);
    assert.equal((await row(c.id)).status, 'expired');
    assert.ok(!(await list()).includes(c.id));
    assert.equal(await uses(), 0);
    await expireStaleOnlineOrders(id);
    assert.equal(await uses(), 0);
    ok('abandonné : la commande expire sans jamais apparaître, et le code promo est rendu');

    // payé chez Stripe, page fermée avant le retour, pas de notification de Stripe
    const paidAway = async () => {
      const o = await order();
      await preparePayment(o.public_token);
      Object.assign(intents.get((await row(o.id)).payment_intent_id!)!, { status: 'succeeded', amount_received: 1000 });
      return o;
    };
    const d = await paidAway();
    await age(d.id);
    await expireStaleOnlineOrders(id);
    assert.deepEqual([(await row(d.id)).status, (await row(d.id)).payment_status], ['preparing', 'paid']);
    assert.ok((await list()).includes(d.id));
    ok('client débité puis parti : la commande n’expire pas, elle part en cuisine');

    const e = await paidAway();
    assert.equal(await switchToCounter(e.public_token), 'closed');
    assert.deepEqual([(await row(e.id)).payment_method, (await row(e.id)).payment_status], ['online', 'paid']);
    ok('déjà débité : on ne lui fait pas payer une seconde fois au comptoir');

    const f = await paidAway();
    const refundsBefore = calls.filter((x) => x.what === 'refund').length;
    assert.deepEqual(await cancelOrderByCustomer(f.public_token), { ok: true, refunded: true });
    assert.equal(calls.filter((x) => x.what === 'refund').length, refundsBefore + 1);
    ok('déjà débité puis annulé par le client : remboursé');

    const flags = async () => [
      (await admin.from('tenant_payments').select('charges_enabled').eq('tenant_id', id).single()).data!.charges_enabled,
      (await admin.from('tenants').select('pay_online_enabled').eq('id', id).single()).data!.pay_online_enabled,
    ];
    const save = (accountId: string) => savePaymentSettings(admin, id, { accountId, feeBps: 0, feeFixedCents: 100 });
    assert.deepEqual(await save(account), { ok: true, accountChanged: false });
    assert.deepEqual(await flags(), [true, true]);
    ok('changer la commission ne coupe pas le paiement en ligne');
    assert.deepEqual(await save(`${account}c`), { ok: true, accountChanged: true });
    assert.deepEqual(await flags(), [false, false]);
    ok('changer de compte Stripe le coupe, le temps de vérifier le nouveau');
    await save(account);
    await admin.from('tenant_payments').update({ charges_enabled: true }).eq('tenant_id', id);
    await admin.from('tenants').update({ pay_online_enabled: true }).eq('id', id);

    const updated = (over: object, from = account) => ({ id: `evt_${n++}`, type: 'account.updated', account: from, data: { object: { id: account, charges_enabled: false, controller: { fees: { payer: 'account' } }, ...over } } }) as unknown as Stripe.Event;
    await handleStripeEvent(updated({}, 'acct_un_autre_snack'));
    assert.deepEqual(await flags(), [true, true]);
    await handleStripeEvent(updated({}));
    assert.deepEqual(await flags(), [false, false]);
    ok('Stripe bloque le compte : le paiement en ligne se coupe ; un autre compte ne peut pas le faire à sa place');
  } finally {
    setStripeForTests(null);
    await admin.from('tenants').delete().eq('slug', 'check-stripe');
  }
  console.log(`\n${passed} vérifications réussies.`);
}

main().catch((e) => {
  console.error('\nÉCHEC :', e instanceof Error ? e.message : e);
  process.exit(1);
});
