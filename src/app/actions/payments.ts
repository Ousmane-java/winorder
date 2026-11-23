'use server';

import { connection } from 'next/server';
import { z } from 'zod';
import { payDemo, preparePayment, switchToCounter, syncPayment, type PaymentSession, type SyncStatus } from '@/lib/payments/orders';

const tokenSchema = z.string().regex(/^[0-9a-f-]{36}$/i);

export type PrepareResult = { ok: true; session: PaymentSession } | { ok: false; error: 'not_found' | 'closed' | 'unavailable' };

/** Ouvre la fenêtre de paiement d'une commande (carte, Apple Pay, Google Pay). */
export async function startPayment(token: string): Promise<PrepareResult> {
  await connection();
  if (!tokenSchema.safeParse(token).success) return { ok: false, error: 'not_found' };
  return preparePayment(token);
}

/** Après le paiement : demande à Stripe l'état réel (ne fait jamais confiance au navigateur). */
export async function checkPayment(token: string): Promise<SyncStatus> {
  await connection();
  if (!tokenSchema.safeParse(token).success) return 'closed';
  return syncPayment(token);
}

/** Fausse carte de démonstration (uniquement quand le serveur est en mode démo). */
export async function payWithDemoCard(token: string, cardNumber: string): Promise<'paid' | 'declined' | 'invalid' | 'closed'> {
  await connection();
  if (!tokenSchema.safeParse(token).success) return 'closed';
  return payDemo(token, String(cardNumber).slice(0, 32));
}

/** « Je préfère payer au comptoir » depuis l'écran de paiement. */
export async function payAtCounterInstead(token: string): Promise<'ok' | 'closed' | 'unavailable'> {
  await connection();
  if (!tokenSchema.safeParse(token).success) return 'closed';
  return switchToCounter(token);
}
