'use server';

import { headers } from 'next/headers';
import { connection } from 'next/server';
import { z } from 'zod';
import { createOrder, type PlaceOrderResult } from '@/lib/orders/create';
import { cancelOrderByCustomer, type CustomerCancelResult } from '@/lib/orders/cancel';
import { getSiteData } from '@/lib/data/site';
import { getPreorderSlots, getSlots, isClosedAt } from '@/lib/data/schedule';
import { RULES, clientIp, rateLimitTake } from '@/lib/rate-limit';
import type { Slot } from '@/lib/schedule';

export type { PlaceOrderResult, CustomerCancelResult };

/** Prise de commande publique (comptoir ou paiement en ligne). Toute la logique et les contrôles sont dans `createOrder`. */
export async function placeOrder(input: unknown): Promise<PlaceOrderResult> {
  const h = await headers();
  const ip = clientIp(h);
  const userAgent = h.get('user-agent') ?? '';
  // Frein large PARTAGÉ entre serveurs, en plus des protections anti-abus de createOrder (qui restent la règle principale) :
  // il ne vise que les envois automatiques. Limites généreuses (un Wi-Fi de snack, un opérateur mobile), voir src/lib/rate-limit/rules.ts.
  const meta = (typeof input === 'object' && input !== null ? input : {}) as { slug?: unknown; deviceId?: unknown };
  const slug = typeof meta.slug === 'string' ? meta.slug.slice(0, 60) : '';
  const device = typeof meta.deviceId === 'string' ? meta.deviceId.slice(0, 40) : '';
  const [byDevice, byNetwork] = await Promise.all([
    rateLimitTake(RULES.orderDevice, [slug, ip, userAgent, device]),
    rateLimitTake(RULES.orderNetwork, [slug, ip]),
  ]);
  if (!byDevice.ok || !byNetwork.ok) return { ok: false, error: 'rate_limited' };
  return createOrder(input, { ip, userAgent });
}

export type SlotsResult = { ok: true; slots: Slot[]; capacity: number; serverTime: string } | { ok: false };

/** Créneaux « pour plus tard » encore réservables, avec ce qui est plein. Le serveur les revérifie à la commande. */
export async function loadSlots(slug: string): Promise<SlotsResult> {
  await connection();
  if (!z.string().min(2).max(60).safeParse(slug).success) return { ok: false };
  const data = await getSiteData(slug);
  if (!data) return { ok: false };
  const now = new Date();
  const slots = await (isClosedAt(data.tenant, now) ? getPreorderSlots : getSlots)(data.tenant, now);
  return { ok: true, slots, capacity: data.tenant.settings.scheduleCapacity, serverTime: now.toISOString() };
}

/** Le client annule SA commande (jeton secret) : seulement tant que c'est encore possible, remboursement automatique si payée en ligne. */
export async function cancelMyOrder(token: string): Promise<CustomerCancelResult> {
  await connection();
  if (!z.string().regex(/^[0-9a-f-]{36}$/i).safeParse(token).success) return { ok: false, error: 'not_found' };
  return cancelOrderByCustomer(token);
}
