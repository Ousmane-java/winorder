import { connection } from 'next/server';
import type Stripe from 'stripe';
import { audit } from '@/lib/audit';
import { verifyWebhook } from '@/lib/payments/stripe';
import { handleStripeEvent } from '@/lib/payments/webhook';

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

  await audit({ action: 'stripe.webhook', details: { type: event.type } });
  try {
    await handleStripeEvent(event);
  } catch (e) {
    console.error('stripe webhook', event.type, e instanceof Error ? e.message : e);
    // 500 : Stripe réessaiera automatiquement
    return Response.json({ error: 'handler' }, { status: 500 });
  }
  return Response.json({ received: true });
}
