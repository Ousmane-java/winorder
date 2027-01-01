import 'server-only';
import type { Json } from '@/lib/supabase/database.types';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Localized } from '@/i18n/config';
import { resolveVisual, type Visual } from '@/lib/visuals';
import { ONLINE_PAYMENT_WINDOW_MINUTES } from '@/lib/payments/config';
import { canCustomerCancel } from '@/lib/orders/cancel';
import { expireOnlineOrder } from '@/lib/payments/orders';
import { isUpcoming } from '@/lib/schedule';
import { asLocalized } from './catalog';

export type PublicOrderItem = {
  name: Localized;
  isMenu: boolean;
  quantity: number;
  lineTotalCents: number;
  note: string | null;
  selections: { group: Localized; options: { name: Localized; qty: number }[] }[];
  removed: Localized[];
  imageUrl: string | null;
  visual: Visual;
};

export type PublicOrder = {
  number: number;
  customerName: string;
  status: string;
  diningMode: 'takeaway' | 'dine_in';
  paymentMethod: 'counter' | 'online';
  paymentStatus: 'unpaid' | 'paid' | 'refunded';
  /** Pour une commande en ligne non réglée : heure limite de paiement. */
  payBy: string | null;
  /** Le snack accepte le paiement au comptoir : le client peut y renoncer à payer en ligne. */
  canPayAtCounter: boolean;
  totalCents: number;
  promoCode: string | null;
  discountCents: number;
  estimatedReadyAt: string | null;
  createdAt: string;
  paidAt: string | null;
  /** commande pour plus tard : l'heure demandée (ISO), sinon null */
  scheduledFor: string | null;
  /** payée et programmée, mais son heure n'approche pas encore : la cuisine n'a pas commencé */
  upcoming: boolean;
  /** numéro de table (sur place) */
  tableLabel: string | null;
  /** le client peut encore annuler cette commande (même règle que côté serveur) */
  canCancel: boolean;
  /** annulée par le client, par l'équipe ou par le système */
  cancelledBy: 'customer' | 'staff' | 'system' | null;
  tenant: { slug: string; name: string; phone: string | null; timezone: string };
  items: PublicOrderItem[];
};

export function parseItem(row: {
  product_name: Json;
  is_menu: boolean;
  quantity: number;
  line_total_cents: number;
  note: string | null;
  selections: Json;
  removed: Json;
}, art?: { imageUrl: string | null; visual: Visual }): PublicOrderItem {
  const selections = Array.isArray(row.selections) ? row.selections : [];
  const removed = Array.isArray(row.removed) ? row.removed : [];
  return {
    name: asLocalized(row.product_name),
    isMenu: row.is_menu,
    quantity: row.quantity,
    lineTotalCents: row.line_total_cents,
    note: row.note,
    selections: selections.map((s) => {
      const sel = (s ?? {}) as Record<string, unknown>;
      const options = Array.isArray(sel.options) ? sel.options : [];
      return {
        group: asLocalized(sel.group),
        options: options.map((o) => {
          const opt = (o ?? {}) as Record<string, unknown>;
          return { name: asLocalized(opt.name), qty: typeof opt.qty === 'number' ? opt.qty : 1 };
        }),
      };
    }),
    removed: removed.map((r) => asLocalized(r)),
    imageUrl: art?.imageUrl ?? null,
    visual: art?.visual ?? resolveVisual({ name: asLocalized(row.product_name), of: 'product' }),
  };
}

/** Commande vue par le CLIENT : retrouvée uniquement grâce à son jeton secret (jamais par son numéro). */
export async function getOrderByToken(token: string): Promise<PublicOrder | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  const admin = createSupabaseAdminClient();
  const { data: order } = await admin
    .from('orders')
    .select('*, tenants!inner(slug, name, phone, timezone, pay_counter_enabled, preorder_counter_allowed, customer_cancel_window_minutes, schedule_release_minutes), order_items(*)')
    .eq('public_token', token)
    .maybeSingle();
  if (!order) return null;
  const tenantRow = order.tenants as unknown as { slug: string; name: string; phone: string | null; timezone: string; customer_cancel_window_minutes: number; schedule_release_minutes: number };
  const tenant = { slug: tenantRow.slug, name: tenantRow.name, phone: tenantRow.phone, timezone: tenantRow.timezone };
  // image et illustration des produits commandés (les noms sont figés dans la commande, pas les images)
  const productIds = [...new Set(order.order_items.map((i) => i.product_id).filter((id): id is string => Boolean(id)))];
  const artById = new Map<string, { imageUrl: string | null; visual: Visual }>();
  if (productIds.length > 0) {
    const { data: products } = await admin.from('products').select('id, name, image_url, visual, categories(name)').in('id', productIds);
    for (const p of products ?? []) {
      const cat = p.categories as unknown as { name: Json } | null;
      artById.set(p.id, {
        imageUrl: p.image_url,
        visual: resolveVisual({ name: asLocalized(p.name), of: 'product', parent: cat ? asLocalized(cat.name) : undefined, explicit: p.visual }),
      });
    }
  }
  const counter = order.tenants as unknown as { pay_counter_enabled: boolean; preorder_counter_allowed: boolean };
  const online = order.payment_method === 'online';
  const payBy = new Date(new Date(order.created_at).getTime() + ONLINE_PAYMENT_WINDOW_MINUTES * 60_000);
  let status = order.status;
  // commande à payer en ligne laissée de côté : elle expire ici aussi, sans attendre le balayage
  if (online && status === 'awaiting_payment' && order.payment_status === 'unpaid' && Date.now() > payBy.getTime()) {
    const result = await expireOnlineOrder(order);
    // le paiement était bien passé : on relit la commande, désormais payée
    if (result === 'paid') return getOrderByToken(token);
    if (result === 'expired') status = 'expired';
  }
  return {
    number: order.number,
    customerName: order.customer_name,
    status,
    diningMode: order.dining_mode as 'takeaway' | 'dine_in',
    paymentMethod: order.payment_method as 'counter' | 'online',
    paymentStatus: order.payment_status as 'unpaid' | 'paid' | 'refunded',
    // une commande à l'avance ne passe au comptoir que si le snack l'autorise
    canPayAtCounter: counter.pay_counter_enabled && (!order.is_preorder || counter.preorder_counter_allowed),
    payBy: online && status === 'awaiting_payment' && order.payment_status === 'unpaid' ? payBy.toISOString() : null,
    totalCents: order.total_cents,
    promoCode: order.promo_code,
    discountCents: order.discount_cents,
    estimatedReadyAt: order.estimated_ready_at,
    createdAt: order.created_at,
    paidAt: order.paid_at,
    scheduledFor: order.scheduled_for,
    upcoming: status === 'preparing' && isUpcoming(order.scheduled_for, Date.now(), tenantRow.schedule_release_minutes),
    tableLabel: order.table_label,
    canCancel: canCustomerCancel(
      { status, payment_method: order.payment_method, payment_status: order.payment_status, paid_at: order.paid_at, scheduled_for: order.scheduled_for, windowMinutes: tenantRow.customer_cancel_window_minutes, releaseMinutes: tenantRow.schedule_release_minutes },
      Date.now(),
    ),
    cancelledBy: order.cancelled_by === 'customer' || order.cancelled_by === 'staff' || order.cancelled_by === 'system' ? order.cancelled_by : null,
    tenant,
    items: order.order_items.map((row) => {
      const art = row.product_id ? artById.get(row.product_id) : undefined;
      return parseItem(row, art);
    }),
  };
}
