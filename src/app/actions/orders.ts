'use server';

import { headers } from 'next/headers';
import { createOrder, type PlaceOrderResult } from '@/lib/orders/create';

export type { PlaceOrderResult };

/** Prise de commande publique (comptoir ou paiement en ligne). Toute la logique et les contrôles sont dans `createOrder`. */
export async function placeOrder(input: unknown): Promise<PlaceOrderResult> {
  const h = await headers();
  return createOrder(input, {
    ip: (h.get('x-forwarded-for') ?? 'local').split(',')[0]!.trim(),
    userAgent: h.get('user-agent') ?? '',
  });
}
