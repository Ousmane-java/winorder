import 'server-only';
import Stripe from 'stripe';
import { CURRENCY } from './config';
import { platformFee } from './fee';

let client: Stripe | null = null;

/** Tests seulement : remplace Stripe par un faux client. */
export function setStripeForTests(fake: Stripe | null) {
  client = fake;
}

/** Client Stripe (clé secrète côté serveur uniquement). */
export function getStripe(): Stripe {
  if (!client) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error('STRIPE_SECRET_KEY manquante');
    client = new Stripe(key, { maxNetworkRetries: 2, timeout: 15_000 });
  }
  return client;
}

export function publishableKey(): string {
  return process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '';
}

/*
 * Chaque snack est le VENDEUR (« direct charges ») : le paiement est créé sur SON compte Stripe, il paie ses frais de carte
 * et ses litiges. L'argent ne passe jamais par le compte de Winorder ; seule la commission éventuelle y arrive.
 * Toutes les requêtes sur un paiement se font donc « au nom » du compte du snack.
 */
const on = (account: string | null | undefined): Stripe.RequestOptions => (account ? { stripeAccount: account } : {});

/** Compte créé pour un snack : il paie ses frais, Stripe porte les soldes négatifs, tableau de bord Stripe complet. */
export function newAccountParams(tenant: { id: string; slug: string; name: string }): Stripe.AccountCreateParams {
  return {
    country: 'FR',
    controller: { fees: { payer: 'account' }, losses: { payments: 'stripe' }, requirement_collection: 'stripe', stripe_dashboard: { type: 'full' } },
    capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
    business_profile: { name: tenant.name },
    metadata: { tenant_id: tenant.id, slug: tenant.slug },
  };
}

/** Un compte d'un ancien type (« express ») ferait payer les frais à Winorder : il est refusé. */
export const paysItsOwnFees = (account: Pick<Stripe.Account, 'controller'>) => account.controller?.fees?.payer === 'account';
export const canSell = (account: Pick<Stripe.Account, 'controller' | 'charges_enabled'>) => Boolean(account.charges_enabled) && paysItsOwnFees(account);

export type IntentInput = {
  orderId: string;
  tenantId: string;
  orderNumber: number;
  amountCents: number;
  accountId: string;
  feeBps: number;
  feeFixedCents: number;
};

/**
 * Crée (ou retrouve) le paiement d'une commande. La clé d'idempotence garantit qu'une même commande
 * n'a jamais deux paiements, même si la page est rechargée ou le serveur relancé.
 */
export async function createIntent(input: IntentInput): Promise<Stripe.PaymentIntent> {
  const fee = platformFee(input.amountCents, input.feeBps, input.feeFixedCents);
  return getStripe().paymentIntents.create(
    {
      amount: input.amountCents,
      currency: CURRENCY,
      // carte bancaire seulement : Apple Pay et Google Pay en font partie. Ni paiement en plusieurs fois, ni virement.
      allowed_payment_method_types: ['card'],
      description: `Commande n°${input.orderNumber}`,
      metadata: { order_id: input.orderId, tenant_id: input.tenantId },
      ...(fee > 0 ? { application_fee_amount: fee } : {}),
    },
    { ...on(input.accountId), idempotencyKey: `order-intent-${input.orderId}` },
  );
}

export async function retrieveIntent(id: string, account: string | null): Promise<Stripe.PaymentIntent> {
  return getStripe().paymentIntents.retrieve(id, {}, on(account));
}

/** Annule un paiement non terminé (commande expirée ou abandonnée). `false` s’il n’a pas pu l’être (déjà payé, annulé ou inconnu). */
export async function cancelIntent(id: string, account: string | null): Promise<boolean> {
  try {
    await getStripe().paymentIntents.cancel(id, {}, on(account));
    return true;
  } catch {
    return false;
  }
}

/** Rembourse intégralement (la commission est rendue aussi). Idempotent : un second appel renvoie le même remboursement. */
export async function refundIntent(id: string, account: string | null): Promise<void> {
  const intent = await retrieveIntent(id, account);
  await getStripe().refunds.create(
    { payment_intent: id, ...(intent.application_fee_amount ? { refund_application_fee: true } : {}) },
    { ...on(account), idempotencyKey: `refund-${id}` },
  );
}

export function verifyWebhook(rawBody: string, signature: string | null): Stripe.Event {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !signature) throw new Error('webhook non configuré');
  return getStripe().webhooks.constructEvent(rawBody, signature, secret);
}
