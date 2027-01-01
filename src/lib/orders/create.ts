import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { priceLine, buildSnapshot } from '@/lib/catalog/pricing';
import type { LineConfig } from '@/lib/catalog/types';
import { fetchCatalog } from '@/lib/data/catalog';
import { toPublicTenant } from '@/lib/data/tenant';
import { isStripeReady } from '@/lib/data/stripe-ready';
import { onlineProvider } from '@/lib/payments/config';
import { businessDate, estimateKitchen, todayIn } from '@/lib/service';
import { cleanTableLabel, findSlot } from '@/lib/schedule';
import { getKitchenLoad } from '@/lib/data/kitchen-load';
import { getPreorderSlots, getSlots, isClosedAt } from '@/lib/data/schedule';
import { preorderPayments } from '@/lib/schedule';
import { getPlatformSettings } from '@/lib/data/platform';
import { findPromo } from '@/lib/data/promo';
import { computeDiscount, judgePromo } from '@/lib/promo';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** Paiements en ligne abandonnés tolérés par appareil (30 min). */
export const MAX_UNPAID_ONLINE_PER_DEVICE = 5;
/** Commandes non réglées tolérées par réseau/Wi-Fi (30 min) : ne vise que les envois automatiques. */
export const MAX_UNPAID_PER_NETWORK = 40;

const lineSchema = z.object({
  productId: z.string().uuid(),
  isMenu: z.boolean(),
  quantity: z.number().int().min(1).max(50),
  selections: z.record(
    z.string().uuid(),
    z.array(z.object({ optionId: z.string().uuid(), qty: z.number().int().min(1).max(20) })).max(40),
  ),
  removed: z.array(z.string().max(60)).max(30),
  note: z.string().max(200),
});

export const orderSchema = z.object({
  slug: z.string().min(2).max(60),
  locale: z.enum(['fr', 'en']),
  /** Référence unique générée par le navigateur : un double envoi ne crée jamais deux commandes. */
  clientRef: z.string().uuid(),
  /** Identifiant aléatoire propre au navigateur du client (facultatif) : distingue deux appareils qui partagent le même Wi-Fi. */
  deviceId: z.string().uuid().optional(),
  customerName: z.string().trim().min(1).max(60),
  customerPhone: z.string().trim().max(30).optional(),
  diningMode: z.enum(['takeaway', 'dine_in']),
  paymentMethod: z.enum(['counter', 'online']),
  note: z.string().trim().max(300).optional(),
  /** code promo saisi par le client (facultatif) : le serveur le revérifie et recalcule la remise */
  promoCode: z.string().trim().max(40).optional(),
  /** début du créneau choisi (ISO) pour une commande « pour plus tard » ; absent = dès que possible */
  scheduledFor: z.string().datetime().optional(),
  /** numéro de table (sur place) */
  tableLabel: z.string().trim().max(20).optional(),
  lines: z.array(lineSchema).min(1).max(40),
});

export type PlaceOrderResult =
  | { ok: true; token: string; online: boolean }
  | {
      ok: false;
      error: 'invalid' | 'closed' | 'paused' | 'rate_limited' | 'min_order' | 'mode' | 'payment' | 'promo' | 'not_found' | 'slot' | 'slot_full' | 'table' | 'generic';
      /** Positions des lignes du panier qui ne sont plus valables (produit retiré, option épuisée…). */
      badLines?: number[];
    };

/**
 * Prise de commande publique. Le navigateur envoie des CHOIX (produit, options, quantités) ;
 * le serveur recharge la carte, revérifie toutes les règles, RECALCULE le prix, puis crée la commande.
 */
export async function createOrder(input: unknown, client: { ip: string; userAgent: string }): Promise<PlaceOrderResult> {
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  const order = parsed.data;

  try {
    const admin = createSupabaseAdminClient();
    const { data: row } = await admin.from('tenants').select('*').eq('slug', order.slug).maybeSingle();
    if (!row || row.status !== 'live') return { ok: false, error: 'not_found' };
    const stripeReady = await isStripeReady(row.id);
    const tenant = toPublicTenant(row, stripeReady);

    // la même commande renvoyée deux fois : on retrouve celle déjà créée, sans rien refaire
    const { data: existing } = await admin
      .from('orders')
      .select('public_token, payment_method')
      .eq('tenant_id', row.id)
      .eq('client_ref', order.clientRef)
      .maybeSingle();
    if (existing) return { ok: true, token: existing.public_token, online: existing.payment_method === 'online' };

    // interrupteur général de la plateforme (console de l'opérateur)
    if ((await getPlatformSettings()).orderingPaused) return { ok: false, error: 'paused' };
    if (!tenant.settings.orderingEnabled) return { ok: false, error: 'paused' };
    const now = new Date();
    // fermé : seule une commande à l'avance passe, sur un créneau du prochain jour d'ouverture
    const preorder = isClosedAt(tenant, now);
    const advance = preorder ? preorderPayments(tenant.settings) : null;
    if (preorder && (!advance || !order.scheduledFor)) return { ok: false, error: 'closed' };
    if (advance && !advance[order.paymentMethod]) return { ok: false, error: 'payment' };

    if (order.diningMode === 'takeaway' && !tenant.settings.acceptTakeaway) return { ok: false, error: 'mode' };
    if (order.diningMode === 'dine_in' && !tenant.settings.acceptDineIn) return { ok: false, error: 'mode' };

    // numéro de table : seulement pour « sur place », obligatoire si le snack l'exige
    let tableLabel: string | null = null;
    if (order.diningMode === 'dine_in' && tenant.settings.tableMode !== 'off') {
      tableLabel = cleanTableLabel(order.tableLabel);
      if (tenant.settings.tableMode === 'required' && !tableLabel) return { ok: false, error: 'table' };
    }

    // commande pour plus tard : le créneau doit faire partie de ceux que le serveur propose MAINTENANT (horaires, délai, capacité)
    let scheduledFor: Date | null = null;
    if (order.scheduledFor) {
      if (!preorder && !tenant.settings.scheduleEnabled) return { ok: false, error: 'slot' };
      const slot = findSlot(await (preorder ? getPreorderSlots : getSlots)(tenant, now), order.scheduledFor);
      if (!slot) return { ok: false, error: 'slot' };
      if (slot.full) return { ok: false, error: 'slot_full' };
      scheduledFor = new Date(slot.start);
    }

    let provider: 'stripe' | 'demo' | null = null;
    if (order.paymentMethod === 'counter') {
      if (!tenant.settings.payCounterEnabled) return { ok: false, error: 'payment' };
    } else {
      // même règle que ce qu’affiche le site : Stripe prêt, ou fausse carte sur un snack de démonstration seulement
      provider = row.pay_online_enabled ? onlineProvider(row.is_demo, stripeReady) : null;
      if (!provider) return { ok: false, error: 'payment' };
    }

    // Anti-abus, pensé pour qu'un client qui commande depuis le Wi-Fi du snack ne soit jamais gêné :
    //  - l'APPAREIL = adresse + navigateur + identifiant propre à ce navigateur (donc deux téléphones sur le même Wi-Fi sont deux appareils) ;
    //  - le RÉSEAU = l'adresse seule, avec un plafond très large qui ne vise que les envois automatiques.
    const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 32);
    const ipHash = hash(`${row.id}:${client.ip}:${client.userAgent}${order.deviceId ? `:${order.deviceId}` : ''}`);
    const netHash = hash(`${row.id}:net:${client.ip}`);
    // appareil bloqué par le snack (fausses commandes, abus)
    const { data: blocked } = await admin.from('blocked_clients').select('ip_hash').eq('ip_hash', ipHash).maybeSingle();
    if (blocked) return { ok: false, error: 'rate_limited' };
    const since = new Date(now.getTime() - 30 * 60_000).toISOString();
    // un même appareil ne laisse pas plus de 5 paiements en ligne entamés et abandonnés ; les commandes au comptoir ne comptent pas
    if (order.paymentMethod === 'online') {
      const { count: unpaidOnline } = await admin
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', row.id)
        .eq('ip_hash', ipHash)
        .eq('payment_method', 'online')
        .eq('status', 'awaiting_payment')
        .gte('created_at', since);
      if ((unpaidOnline ?? 0) >= MAX_UNPAID_ONLINE_PER_DEVICE) return { ok: false, error: 'rate_limited' };
    }
    // plafond par réseau, toutes méthodes : très au-dessus de ce qu'un vrai snack peut produire depuis un seul Wi-Fi
    const { count: unpaidOnNetwork } = await admin
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', row.id)
      .eq('net_hash', netHash)
      .eq('status', 'awaiting_payment')
      .gte('created_at', since);
    if ((unpaidOnNetwork ?? 0) >= MAX_UNPAID_PER_NETWORK) return { ok: false, error: 'rate_limited' };

    // le serveur recharge la carte et recalcule chaque ligne
    const catalog = await fetchCatalog(admin, row.id);
    const snapshots = [];
    const badLines: number[] = [];
    let subtotal = 0;
    for (const [index, line] of order.lines.entries()) {
      const cfg: LineConfig = line;
      const priced = priceLine(catalog, cfg);
      if (priced.errors.length > 0) {
        badLines.push(index);
        continue;
      }
      const snap = buildSnapshot(catalog, cfg);
      subtotal += snap.line_total_cents;
      snapshots.push(snap);
    }
    if (badLines.length > 0) return { ok: false, error: 'invalid', badLines };
    if (subtotal < tenant.settings.minOrderCents) return { ok: false, error: 'min_order' };
    // code promo : revérifié ici, remise recalculée par le serveur (jamais celle du navigateur)
    let discount = 0;
    let promoId: string | null = null;
    let promoCode: string | null = null;
    if (order.promoCode) {
      const promo = await findPromo(admin, row.id, order.promoCode);
      if (!promo || !judgePromo(promo, subtotal, todayIn(tenant.timezone)).ok) return { ok: false, error: 'promo' };
      discount = computeDiscount(promo, subtotal);
      if (discount <= 0) return { ok: false, error: 'promo' };
      promoId = promo.id;
      promoCode = promo.code;
    }
    const total = subtotal - discount;
    // Stripe refuse les paiements sous 0,50 €
    if (order.paymentMethod === 'online' && total < 50) return { ok: false, error: 'min_order' };

    // heure annoncée : celle du créneau choisi, ou l'estimation selon la charge de la cuisine
    const load = await getKitchenLoad(row.id, tenant.settings.scheduleReleaseMinutes);
    const readyAt =
      scheduledFor ??
      estimateKitchen({
        now,
        prepMinutes: tenant.settings.prepMinutes,
        extraMinutesPerOrder: tenant.settings.extraMinutesPerOrder,
        rushExtraMinutes: tenant.settings.rushExtraMinutes,
        queueCount: load.queueCount,
        observedMinutes: load.observedMinutes,
      }).readyAt;

    // la fonction réserve le créneau de façon atomique (jamais plus de commandes que la capacité, même simultanées)
    const { data, error } = await admin.rpc('create_order_flow', {
      p_tenant: row.id,
      // une commande à l'avance compte (numéro, bilan) pour le jour du retrait
      p_business_date: businessDate(preorder && scheduledFor ? scheduledFor : now, tenant.timezone),
      p_order: {
        customer_name: order.customerName,
        customer_phone: (order.customerPhone ?? '').replace(/[^\d+\s().-]/g, ''),
        dining_mode: order.diningMode,
        payment_method: order.paymentMethod,
        payment_provider: provider ?? '',
        subtotal_cents: subtotal,
        total_cents: total,
        discount_cents: discount,
        promo_code: promoCode ?? '',
        promo_code_id: promoId ?? '',
        locale: order.locale,
        note: order.note ?? '',
        estimated_ready_at: readyAt.toISOString(),
        ip_hash: ipHash,
        net_hash: netHash,
        client_ref: order.clientRef,
        preorder,
      },
      p_scheduled_for: scheduledFor ? scheduledFor.toISOString() : (null as unknown as string),
      p_capacity: tenant.settings.scheduleCapacity,
      p_table: tableLabel ?? (null as unknown as string),
      p_items: snapshots.map((s) => ({
        product_id: s.product_id,
        product_name: s.product_name,
        is_menu: s.is_menu,
        quantity: s.quantity,
        unit_price_cents: s.unit_price_cents,
        line_total_cents: s.line_total_cents,
        note: s.note,
        selections: s.selections,
        removed: s.removed,
      })),
    });
    const created = data?.[0];
    // dernier passage d'un code pris par quelqu'un d'autre entre-temps : le client est prévenu, rien n'est créé
    if (error?.message?.includes('promo_unavailable')) return { ok: false, error: 'promo' };
    // le dernier créneau a été pris par quelqu'un d'autre entre-temps : le client en choisit un autre, rien n'est créé
    if (error?.message?.includes('slot_full')) return { ok: false, error: 'slot_full' };
    if (error || !created) {
      console.error('create_order failed', error?.message);
      return { ok: false, error: 'generic' };
    }
    return { ok: true, token: created.token, online: order.paymentMethod === 'online' };
  } catch (e) {
    console.error('createOrder error', e);
    return { ok: false, error: 'generic' };
  }
}
