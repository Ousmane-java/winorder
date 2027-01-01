import 'server-only';
import { SNACK_VISIBLE } from '@/lib/orders/visible';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { asLocalized } from './catalog';
import { localParts } from '@/lib/service';
import {
  buildReport,
  comparisonFor,
  resolvePeriod,
  type CatalogInfo,
  type Comparison,
  type OrderStatus,
  type Period,
  type PeriodChoice,
  type Report,
  type ReportItem,
  type ReportOrder,
} from '@/lib/stats-report';

const PAGE = 500;
/** Garde-fou : au-delà, on s'arrête plutôt que de saturer le serveur (un snack très actif fait environ 10 000 commandes par mois). */
const MAX_ORDERS = 60_000;

const ORDER_COLUMNS =
  'id, number, business_date, created_at, status, payment_status, payment_method, dining_mode, subtotal_cents, discount_cents, total_cents, promo_code, paid_at, ready_at';

type ItemRow = { product_id: string | null; product_name: unknown; quantity: number; line_total_cents: number; selections: unknown };
type OrderRow = {
  id: string;
  number: number;
  business_date: string;
  created_at: string;
  status: string;
  payment_status: string;
  payment_method: string;
  dining_mode: string;
  subtotal_cents: number;
  discount_cents: number;
  total_cents: number;
  promo_code: string | null;
  paid_at: string | null;
  ready_at: string | null;
  order_items?: ItemRow[];
};

function parseSelections(raw: unknown): ReportItem['selections'] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((g) => {
    const group = (g ?? {}) as { group?: unknown; options?: unknown };
    if (!Array.isArray(group.options)) return [];
    return [
      {
        group: asLocalized(group.group),
        options: group.options.flatMap((o) => {
          const opt = (o ?? {}) as { name?: unknown; qty?: unknown };
          return [{ name: asLocalized(opt.name), qty: Number.isFinite(Number(opt.qty)) ? Number(opt.qty) : 1 }];
        }),
      },
    ];
  });
}

export function toReportOrder(o: OrderRow): ReportOrder {
  return {
    id: o.id,
    number: o.number,
    businessDate: o.business_date,
    createdAt: o.created_at,
    status: o.status as OrderStatus,
    paymentStatus: o.payment_status as ReportOrder['paymentStatus'],
    paymentMethod: o.payment_method as ReportOrder['paymentMethod'],
    diningMode: o.dining_mode as ReportOrder['diningMode'],
    subtotalCents: o.subtotal_cents,
    discountCents: o.discount_cents,
    totalCents: o.total_cents,
    promoCode: o.promo_code,
    paidAt: o.paid_at,
    readyAt: o.ready_at,
    items: (o.order_items ?? []).map((i) => ({
      productId: i.product_id,
      name: asLocalized(i.product_name),
      quantity: i.quantity,
      lineTotalCents: i.line_total_cents,
      selections: parseSelections(i.selections),
    })),
  };
}

/** Toutes les commandes d'un snack entre deux jours (bornes incluses), page par page : jamais tronquées en silence. */
export async function loadOrdersBetween(tenantId: string, from: string, to: string, withItems: boolean): Promise<ReportOrder[]> {
  const admin = createSupabaseAdminClient();
  const out: ReportOrder[] = [];
  for (let offset = 0; offset < MAX_ORDERS; offset += PAGE) {
    const { data, error } = await admin
      .from('orders')
      .select(withItems ? `${ORDER_COLUMNS}, order_items(product_id, product_name, quantity, line_total_cents, selections)` : ORDER_COLUMNS)
      .eq('tenant_id', tenantId)
      .gte('business_date', from)
      .lte('business_date', to)
      .or(SNACK_VISIBLE)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (error) throw new Error('Chargement des commandes impossible : ' + error.message);
    const rows = (data ?? []) as unknown as OrderRow[];
    out.push(...rows.map(toReportOrder));
    if (rows.length < PAGE) break;
  }
  return out;
}

export async function loadCatalogInfo(tenantId: string): Promise<CatalogInfo> {
  const admin = createSupabaseAdminClient();
  const [products, categories] = await Promise.all([
    admin.from('products').select('id, name, category_id, is_available').eq('tenant_id', tenantId),
    admin.from('categories').select('id, name').eq('tenant_id', tenantId),
  ]);
  return {
    products: (products.data ?? []).map((p) => ({ id: p.id, name: asLocalized(p.name), categoryId: p.category_id, isAvailable: p.is_available })),
    categories: (categories.data ?? []).map((c) => ({ id: c.id, name: asLocalized(c.name) })),
  };
}

export type ServiceReport = {
  choice: PeriodChoice;
  period: Period;
  today: string;
  report: Report;
  previous: Report;
  comparison: Comparison;
};

/** Bilan complet d'une période, avec la période de comparaison équitable (même heure, mêmes jours). */
export async function loadServiceReport(
  tenant: { id: string; timezone: string },
  input: { p?: string | null; date?: string | null; month?: string | null },
  now: Date = new Date(),
): Promise<ServiceReport> {
  const local = localParts(now, tenant.timezone);
  const today = local.ymd;
  const { choice, period } = resolvePeriod(input, today);
  const comparison = comparisonFor(period, today, local.minutes);
  const catalog = await loadCatalogInfo(tenant.id);

  const [orders, previousOrders] = await Promise.all([
    loadOrdersBetween(tenant.id, period.from, period.to, true),
    loadOrdersBetween(tenant.id, comparison.period.from, comparison.period.to, false),
  ]);

  return {
    choice,
    period,
    today,
    report: buildReport(orders, { timeZone: tenant.timezone, from: period.from, to: period.to, catalog }),
    previous: buildReport(previousOrders, { timeZone: tenant.timezone, from: comparison.period.from, to: comparison.period.to, cutoff: comparison.cutoff }),
    comparison,
  };
}
