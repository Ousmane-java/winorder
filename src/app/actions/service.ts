'use server';

import { updateTag } from 'next/cache';
import { z } from 'zod';
import { assertAccess, assertOperational, atLeast } from '@/lib/auth';
import { loadBoardState, type BoardState, type OrderStatus } from '@/lib/data/board';
import { auditAccess } from '@/lib/audit';
import { uncollectCore } from '@/lib/orders/uncollect';
import { setOrderDeviceBlocked } from '@/lib/orders/block';
import { refundOnlineOrder } from '@/lib/payments/orders';
import { releasePromoUse } from '@/lib/orders/promo-use';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

type Result = { ok: true } | { ok: false; error: 'forbidden' | 'stale' | 'invalid' | 'refund_failed' };

const slugSchema = z.string().min(2).max(60);
const idSchema = z.string().uuid();

/** Rafraîchit l'écran de service : fait expirer les commandes oubliées puis renvoie l'état à jour. */
export async function loadBoard(slug: string, started = false): Promise<BoardState | null> {
  try {
    const access = await assertAccess(slugSchema.parse(slug), 'staff');
    // seul l’écran du snack compte comme « connecté » : pas celui ouvert par Winorder
    return await loadBoardState(access.tenant, { alive: started === true && access.role !== 'operator' });
  } catch {
    return null;
  }
}

type Step = 'pay' | 'ready' | 'complete';

const FORWARD: Record<Step, { from: OrderStatus; to: OrderStatus; event: string }> = {
  pay: { from: 'awaiting_payment', to: 'preparing', event: 'paid' },
  ready: { from: 'preparing', to: 'ready', event: 'ready' },
  complete: { from: 'ready', to: 'completed', event: 'completed' },
};

/** Fait avancer une commande d'une étape : Encaisser -> Prête -> Remise. Le changement est conditionnel (jamais de course entre deux tablettes). */
export async function advanceOrder(slug: string, orderId: string, step: Step): Promise<Result> {
  if (!slugSchema.safeParse(slug).success || !idSchema.safeParse(orderId).success || !(step in FORWARD)) {
    return { ok: false, error: 'invalid' };
  }
  let access;
  try {
    access = await assertAccess(slug, 'staff');
  } catch {
    return { ok: false, error: 'forbidden' };
  }
  const { from, to, event } = FORWARD[step];
  const now = new Date().toISOString();
  const patch =
    step === 'pay'
      ? { status: to, payment_status: 'paid', paid_at: now }
      : step === 'ready'
        ? { status: to, ready_at: now }
        : { status: to, completed_at: now };

  const admin = createSupabaseAdminClient();
  let query = admin.from('orders').update(patch).eq('id', orderId).eq('tenant_id', access.tenant.id).eq('status', from);
  // « Encaisser » n'existe que pour le comptoir : une commande en ligne est encaissée par la banque, jamais à la main
  if (step === 'pay') query = query.eq('payment_method', 'counter');
  const { data } = await query.select('id');
  if (!data || data.length === 0) return { ok: false, error: 'stale' };
  await admin.from('order_events').insert({ order_id: orderId, tenant_id: access.tenant.id, type: event, user_id: access.userId });
  return { ok: true };
}

const BACKWARD: Record<Step, { from: OrderStatus; to: OrderStatus; event: string }> = {
  pay: { from: 'preparing', to: 'awaiting_payment', event: 'unpaid' },
  ready: { from: 'ready', to: 'preparing', event: 'unready' },
  complete: { from: 'completed', to: 'ready', event: 'reopened' },
};

/** Annule le dernier clic (bandeau « Annuler »). Une commande payée EN LIGNE ne peut jamais redevenir « à encaisser ». */
export async function revertOrder(slug: string, orderId: string, step: Step): Promise<Result> {
  if (!slugSchema.safeParse(slug).success || !idSchema.safeParse(orderId).success || !(step in BACKWARD)) {
    return { ok: false, error: 'invalid' };
  }
  let access;
  try {
    access = await assertAccess(slug, 'staff');
  } catch {
    return { ok: false, error: 'forbidden' };
  }
  const { from, to, event } = BACKWARD[step];
  const patch =
    step === 'pay'
      ? { status: to, payment_status: 'unpaid', paid_at: null }
      : step === 'ready'
        ? { status: to, ready_at: null }
        : { status: to, completed_at: null };

  const admin = createSupabaseAdminClient();
  let query = admin.from('orders').update(patch).eq('id', orderId).eq('tenant_id', access.tenant.id).eq('status', from);
  if (step === 'pay') query = query.eq('payment_method', 'counter');
  const { data } = await query.select('id');
  if (!data || data.length === 0) return { ok: false, error: 'stale' };
  await admin.from('order_events').insert({ order_id: orderId, tenant_id: access.tenant.id, type: event, user_id: access.userId });
  return { ok: true };
}

/** Annule une commande. Une commande non réglée peut être annulée par l'équipe ; une commande déjà payée (remboursement) demande un gérant. */
export async function cancelOrder(slug: string, orderId: string): Promise<Result> {
  if (!slugSchema.safeParse(slug).success || !idSchema.safeParse(orderId).success) return { ok: false, error: 'invalid' };
  let access;
  try {
    access = await assertAccess(slug, 'staff');
  } catch {
    return { ok: false, error: 'forbidden' };
  }
  const admin = createSupabaseAdminClient();
  const { data: order } = await admin
    .from('orders')
    .select('status, payment_status, payment_method, promo_code')
    .eq('id', orderId)
    .eq('tenant_id', access.tenant.id)
    .maybeSingle();
  if (!order || !['awaiting_payment', 'preparing', 'ready'].includes(order.status)) return { ok: false, error: 'stale' };
  // en ligne et pas encore payée : le snack ne la voit pas, il n’a donc rien à annuler (elle expire toute seule)
  if (order.payment_method === 'online' && order.payment_status === 'unpaid') return { ok: false, error: 'stale' };
  const wasPaid = order.payment_status === 'paid';
  // rembourser reste une décision du snack
  if (wasPaid && (access.role === 'operator' || !atLeast(access.role, 'manager'))) return { ok: false, error: 'forbidden' };
  // payé en ligne : l'argent est rendu AVANT d'annuler ; si le remboursement échoue, la commande reste telle quelle
  if (wasPaid && order.payment_method === 'online') {
    const refunded = await refundOnlineOrder(orderId);
    if (!refunded) {
      await auditAccess(access, 'order.refund_failed', { order: orderId });
      return { ok: false, error: 'refund_failed' };
    }
  }

  const { data } = await admin
    .from('orders')
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      ...(wasPaid ? { payment_status: 'refunded' } : {}),
    })
    .eq('id', orderId)
    .eq('tenant_id', access.tenant.id)
    .eq('status', order.status)
    .select('id');
  if (!data || data.length === 0) return { ok: false, error: 'stale' };
  await releasePromoUse(admin, access.tenant.id, order.promo_code);
  await admin.from('order_events').insert({ order_id: orderId, tenant_id: access.tenant.id, type: 'cancelled', user_id: access.userId });
  await auditAccess(access, 'order.cancelled', { order: orderId, wasPaid, online: order.payment_method === 'online' });
  return { ok: true };
}

const reasonSchema = z.object({ fr: z.string().trim().min(1).max(200), en: z.string().trim().max(200).optional() });

/**
 * Pause des commandes en ligne : le site prévient le client dès le départ, avec la raison si elle est donnée.
 * Reprendre efface la raison.
 */
export async function setOrderingPaused(slug: string, paused: boolean, reason?: { fr: string; en?: string }): Promise<Result> {
  if (!slugSchema.safeParse(slug).success) return { ok: false, error: 'invalid' };
  const parsedReason = reason ? reasonSchema.safeParse(reason) : null;
  if (reason && !parsedReason?.success) return { ok: false, error: 'invalid' };
  let access;
  try {
    access = await assertAccess(slug, 'staff');
  } catch {
    return { ok: false, error: 'forbidden' };
  }
  const admin = createSupabaseAdminClient();
  const message = paused && parsedReason?.success ? { fr: parsedReason.data.fr, ...(parsedReason.data.en ? { en: parsedReason.data.en } : {}) } : null;
  await admin.from('tenants').update({ ordering_enabled: !paused, pause_message: message }).eq('id', access.tenant.id);
  await auditAccess(access, paused ? 'tenant.paused' : 'tenant.resumed', { reason: message?.fr ?? null });
  updateTag(`tenant:${slug}`);
  return { ok: true };
}

/** Bouton « coup de feu » : ajoute des minutes à toutes les estimations. */
export async function setRushMinutes(slug: string, minutes: number): Promise<Result> {
  const parsed = z.number().int().min(0).max(60).safeParse(minutes);
  if (!slugSchema.safeParse(slug).success || !parsed.success) return { ok: false, error: 'invalid' };
  let access;
  try {
    access = await assertAccess(slug, 'staff');
  } catch {
    return { ok: false, error: 'forbidden' };
  }
  const admin = createSupabaseAdminClient();
  await admin.from('tenants').update({ rush_extra_minutes: parsed.data }).eq('id', access.tenant.id);
  updateTag(`tenant:${slug}`);
  return { ok: true };
}

const reasonTextSchema = z.string().trim().max(200);

/**
 * « Annuler l'encaissement » (gérant seulement) : remet une commande encaissée AU COMPTOIR « à encaisser » (ex. cliquée par erreur).
 * Impossible pour une commande payée en ligne (l'argent est chez Stripe), déjà remise, annulée ou expirée.
 * Tracé : événement de la commande + journal d'audit (qui, quand, ancien état, raison). La commande sort aussitôt des chiffres.
 */
export async function uncollectOrder(slug: string, orderId: string, reason?: string): Promise<Result> {
  const parsedReason = reasonTextSchema.safeParse(reason ?? '');
  if (!slugSchema.safeParse(slug).success || !idSchema.safeParse(orderId).success || !parsedReason.success) return { ok: false, error: 'invalid' };
  let access;
  try {
    access = await assertOperational(slug, 'manager');
  } catch {
    return { ok: false, error: 'forbidden' };
  }
  const done = await uncollectCore(createSupabaseAdminClient(), { tenantId: access.tenant.id, orderId, userId: access.userId });
  if (!done.ok) return done;
  await auditAccess(access, 'order.uncollected', { order: orderId, number: done.number, from: done.from, reason: parsedReason.data || null });
  return { ok: true };
}

/** Gérant : bloque ou débloque l'appareil qui a passé une de SES commandes (fausses commandes). Journalisé. */
export async function setDeviceBlocked(slug: string, orderId: string, blocked: boolean): Promise<Result> {
  if (!slugSchema.safeParse(slug).success || !idSchema.safeParse(orderId).success || typeof blocked !== 'boolean') return { ok: false, error: 'invalid' };
  let access;
  try {
    access = await assertOperational(slug, 'manager');
  } catch {
    return { ok: false, error: 'forbidden' };
  }
  const done = await setOrderDeviceBlocked(createSupabaseAdminClient(), { tenantId: access.tenant.id, orderId, blocked, by: access.email });
  if (!done) return { ok: false, error: 'stale' };
  await auditAccess(access, blocked ? 'client.blocked' : 'client.unblocked', { order: orderId });
  return { ok: true };
}
