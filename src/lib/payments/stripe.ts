import 'server-only';
import Stripe from 'stripe';
import { CURRENCY } from './config';

let client: Stripe | null = null;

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

export type IntentInput = {
  orderId: string;
  tenantId: string;
  orderNumber: number;
  amountCents: number;
  destinationAccount: string | null;
  feeBps: number;
};

/**
 * Crée (ou retrouve) le paiement d'une commande. La clé d'idempotence garantit qu'une même commande
 * n'a jamais deux paiements, même si la page est rechargée ou le serveur relancé.
 * Argent : « destination charge » — le paiement passe par la plateforme puis est reversé au snack,
 * moins la commission (application_fee_amount).
 */
export async function createIntent(input: IntentInput): Promise<Stripe.PaymentIntent> {
  const fee = input.destinationAccount ? Math.min(Math.round((input.amountCents * input.feeBps) / 10_000), input.amountCents - 1) : 0;
  return getStripe().paymentIntents.create(
    {
      amount: input.amountCents,
      currency: CURRENCY,
      automatic_payment_methods: { enabled: true },
      description: `Commande n°${input.orderNumber}`,
      metadata: { order_id: input.orderId, tenant_id: input.tenantId },
      ...(input.destinationAccount
        ? {
            transfer_data: { destination: input.destinationAccount },
            ...(fee > 0 ? { application_fee_amount: fee } : {}),
          }
        : {}),
    },
    { idempotencyKey: `order-intent-${input.orderId}` },
  );
}

export async function retrieveIntent(id: string): Promise<Stripe.PaymentIntent> {
  return getStripe().paymentIntents.retrieve(id);
}

/** Annule un paiement non terminé (commande expirée ou abandonnée). Sans erreur si déjà terminé. */
export async function cancelIntent(id: string): Promise<void> {
  try {
    await getStripe().paymentIntents.cancel(id);
  } catch {
    /* déjà payé, annulé ou inconnu : rien à faire */
  }
}

/** Rembourse intégralement. Idempotent : un second appel renvoie le même remboursement. */
export async function refundIntent(id: string): Promise<void> {
  const intent = await retrieveIntent(id);
  const connected = Boolean(intent.transfer_data?.destination);
  await getStripe().refunds.create(
    { payment_intent: id, ...(connected ? { reverse_transfer: true, refund_application_fee: true } : {}) },
    { idempotencyKey: `refund-${id}` },
  );
}

export function verifyWebhook(rawBody: string, signature: string | null): Stripe.Event {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !signature) throw new Error('webhook non configuré');
  return getStripe().webhooks.constructEvent(rawBody, signature, secret);
}
