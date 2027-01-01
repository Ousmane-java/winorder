import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { releasePromoUse } from '@/lib/orders/promo-use';
import { SNACK_VISIBLE } from '@/lib/orders/visible';
import { expireStaleOnlineOrders } from '@/lib/payments/orders';
import { parseItem, type PublicOrderItem } from './orders';

export type OrderStatus = 'awaiting_payment' | 'preparing' | 'ready' | 'completed' | 'cancelled' | 'expired';

export type BoardOrder = {
  id: string;
  number: number;
  customerName: string;
  /** donné par le client s'il le souhaite, « pour le prévenir en cas de problème » (espaces privés seulement) */
  customerPhone: string | null;
  status: OrderStatus;
  paymentMethod: 'counter' | 'online';
  paymentStatus: string;
  diningMode: 'takeaway' | 'dine_in';
  totalCents: number;
  /** code promo utilisé et remise accordée (le montant à encaisser est déjà le total remisé) */
  promoCode: string | null;
  discountCents: number;
  note: string | null;
  createdAt: string;
  estimatedReadyAt: string | null;
  /** commande pour plus tard : l'heure demandée (ISO) */
  scheduledFor: string | null;
  /** numéro de table (sur place) */
  tableLabel: string | null;
  items: PublicOrderItem[];
};

export type BoardState = {
  /** fuseau horaire du snack (pour afficher les heures demandées) */
  timezone: string;
  orders: BoardOrder[];
  recent: BoardOrder[];
  ordering: {
    enabled: boolean;
    rushMinutes: number;
    expiryMinutes: number;
    /** une commande « à venir » rejoint les commandes à préparer X minutes avant l'heure demandée */
    releaseMinutes: number;
    /** une commande en préparation passe à l'orange puis au rouge après ces minutes */
    orangeMinutes: number;
    redMinutes: number;
  };
  serverTime: string;
};

type OrderRow = {
  id: string;
  number: number;
  customer_name: string;
  customer_phone: string | null;
  status: string;
  payment_method: string;
  payment_status: string;
  dining_mode: string;
  total_cents: number;
  promo_code: string | null;
  discount_cents: number;
  note: string | null;
  created_at: string;
  estimated_ready_at: string | null;
  scheduled_for: string | null;
  table_label: string | null;
  order_items: Parameters<typeof parseItem>[0][];
};

export function toBoardOrder(o: OrderRow): BoardOrder {
  return {
    id: o.id,
    number: o.number,
    customerName: o.customer_name,
    customerPhone: o.customer_phone || null,
    status: o.status as OrderStatus,
    paymentMethod: o.payment_method as 'counter' | 'online',
    paymentStatus: o.payment_status,
    diningMode: o.dining_mode as 'takeaway' | 'dine_in',
    totalCents: o.total_cents,
    promoCode: o.promo_code,
    discountCents: o.discount_cents,
    note: o.note,
    createdAt: o.created_at,
    estimatedReadyAt: o.estimated_ready_at,
    scheduledFor: o.scheduled_for,
    tableLabel: o.table_label,
    items: o.order_items.map((row) => parseItem(row)),
  };
}

/** Les commandes à encaisser jamais réglées expirent toutes seules (délai réglé par le snack). */
export async function expireStaleOrders(tenantId: string, expiryMinutes: number) {
  const admin = createSupabaseAdminClient();
  const limit = new Date(Date.now() - expiryMinutes * 60_000).toISOString();
  const expire = () =>
    admin
      .from('orders')
      .update({ status: 'expired', cancelled_at: new Date().toISOString(), cancelled_by: 'system' })
      .eq('tenant_id', tenantId)
      .eq('payment_method', 'counter')
      .eq('status', 'awaiting_payment');
  // commande immédiate : le délai court depuis la commande ; commande pour plus tard : depuis l'heure demandée (elle n'est pas « oubliée » avant)
  const [now, later] = await Promise.all([
    expire().is('scheduled_for', null).lt('created_at', limit).select('promo_code'),
    expire().not('scheduled_for', 'is', null).lt('scheduled_for', limit).select('promo_code'),
  ]);
  for (const o of [...(now.data ?? []), ...(later.data ?? [])]) await releasePromoUse(admin, tenantId, o.promo_code);
  await expireStaleOnlineOrders(tenantId);
}

export async function loadBoardState(tenant: {
  id: string;
  ordering_enabled: boolean;
  rush_extra_minutes: number;
  counter_expiry_minutes: number;
  schedule_release_minutes: number;
  alert_orange_minutes: number;
  alert_red_minutes: number;
  timezone: string;
}, options: { alive?: boolean } = {}): Promise<BoardState> {
  const admin = createSupabaseAdminClient();
  // « signe de vie » de l'écran de service : la console de l'opérateur détecte ainsi un snack ouvert sans écran connecté
  // Envoyé seulement une fois le service démarré : une tablette restée sur l’écran d’accueil ne sonne pas, elle ne compte pas.
  if (options.alive) await admin.from('tenants').update({ service_last_seen_at: new Date().toISOString() }).eq('id', tenant.id);
  await expireStaleOrders(tenant.id, tenant.counter_expiry_minutes);

  const select = '*, order_items(*)';
  const since = new Date(Date.now() - 12 * 3600_000).toISOString();
  const [active, recent] = await Promise.all([
    admin
      .from('orders')
      .select(select)
      .eq('tenant_id', tenant.id)
      .in('status', ['awaiting_payment', 'preparing', 'ready'])
      // une commande à payer EN LIGNE n'apparaît qu'une fois réglée : le comptoir n'a rien à encaisser, la cuisine rien à préparer
      .or(SNACK_VISIBLE)
      .order('created_at', { ascending: true }),
    admin
      .from('orders')
      .select(select)
      .eq('tenant_id', tenant.id)
      .in('status', ['completed', 'cancelled', 'expired'])
      // passées récemment, ou passées à l’avance pour un retrait récent
      .or(`created_at.gte.${since},scheduled_for.gte.${since}`)
      .or(SNACK_VISIBLE)
      .order('created_at', { ascending: false })
      .limit(15),
  ]);

  return {
    timezone: tenant.timezone,
    orders: (active.data ?? []).map((o) => toBoardOrder(o as unknown as OrderRow)),
    recent: (recent.data ?? []).map((o) => toBoardOrder(o as unknown as OrderRow)),
    ordering: {
      enabled: tenant.ordering_enabled,
      rushMinutes: tenant.rush_extra_minutes,
      expiryMinutes: tenant.counter_expiry_minutes,
      releaseMinutes: tenant.schedule_release_minutes,
      orangeMinutes: tenant.alert_orange_minutes,
      redMinutes: tenant.alert_red_minutes,
    },
    serverTime: new Date().toISOString(),
  };
}
