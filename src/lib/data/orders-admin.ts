import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { addDays } from './stats';
import { businessDate } from '@/lib/service';
import { SNACK_VISIBLE } from '@/lib/orders/visible';
import { isYmd, summarizeOrders, type ReportOrder } from '@/lib/stats-report';
import { toBoardOrder, type BoardOrder } from './board';

export type OrderFilters = {
  /** `custom` = période précise (`from` / `to`), par exemple depuis le Bilan du service */
  range: 'today' | '7d' | '30d' | 'all' | 'custom';
  from: string;
  to: string;
  status: 'all' | 'completed' | 'cancelled' | 'expired' | 'active';
  pay: 'all' | 'counter' | 'online';
  q: string;
  page: number;
};

export const PAGE_SIZE = 25;

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

export function parseFilters(sp: Record<string, string | string[] | undefined>): OrderFilters {
  const page = Number(Array.isArray(sp.page) ? sp.page[0] : sp.page);
  const q = Array.isArray(sp.q) ? sp.q[0] : sp.q;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const from = one(sp.from);
  const to = one(sp.to);
  const rangeParam = one(sp.range);
  // une période précise (depuis le Bilan) ne s'applique que si aucun autre choix de période n'est fait dans le formulaire
  const custom = isYmd(from) && isYmd(to) && from <= to && (rangeParam === undefined || rangeParam === 'custom');
  return {
    range: custom ? 'custom' : pick(sp.range, ['today', '7d', '30d', 'all'] as const, '7d'),
    from: custom ? from : '',
    to: custom ? to : '',
    status: pick(sp.status, ['all', 'completed', 'cancelled', 'expired', 'active'] as const, 'all'),
    pay: pick(sp.pay, ['all', 'counter', 'online'] as const, 'all'),
    q: (q ?? '').trim().slice(0, 60),
    page: Number.isFinite(page) && page > 0 ? Math.floor(page) : 1,
  };
}

export type OrderRow = BoardOrder & { businessDate: string };

/** Les mêmes filtres pour la liste, le résumé et l'export : les chiffres se recoupent toujours. */
function applyFilters<Q extends { eq: (c: string, v: string | number) => Q; gte: (c: string, v: string) => Q; lte: (c: string, v: string) => Q; in: (c: string, v: string[]) => Q; ilike: (c: string, v: string) => Q; or: (f: string) => Q }>(
  query: Q,
  tenant: { timezone: string },
  f: OrderFilters,
): Q {
  const today = businessDate(new Date(), tenant.timezone);
  // jamais les paiements en ligne non terminés : ni dans la liste, ni dans les totaux, ni dans l’export
  let q = query.or(SNACK_VISIBLE);
  if (f.range === 'today') q = q.eq('business_date', today);
  else if (f.range === '7d') q = q.gte('business_date', addDays(today, -6));
  else if (f.range === '30d') q = q.gte('business_date', addDays(today, -29));
  else if (f.range === 'custom') q = q.gte('business_date', f.from).lte('business_date', f.to);

  if (f.status === 'active') q = q.in('status', ['awaiting_payment', 'preparing', 'ready']);
  else if (f.status !== 'all') q = q.eq('status', f.status);
  if (f.pay !== 'all') q = q.eq('payment_method', f.pay);

  if (f.q) {
    const digits = f.q.replace(/^#/, '');
    // peu de chiffres : un numéro de commande ; beaucoup : un numéro de téléphone (tapé avec ou sans espaces)
    const phone = f.q.replace(/[\s().-]/g, '');
    if (/^\+?\d{6,}$/.test(phone)) q = q.ilike('customer_phone', `%${phone.split('').join('%')}%`);
    else if (/^\d+$/.test(digits)) q = q.eq('number', Number(digits));
    else q = q.ilike('customer_name', `%${f.q.replace(/[%_,()]/g, '')}%`);
  }
  return q;
}

export async function searchOrders(
  tenant: { id: string; timezone: string },
  f: OrderFilters,
  opts: { limit?: number; offset?: number } = {},
): Promise<{ rows: OrderRow[]; total: number }> {
  const admin = createSupabaseAdminClient();
  const base = admin.from('orders').select('*, order_items(*)', { count: 'exact' }).eq('tenant_id', tenant.id);
  const query = applyFilters(base, tenant, f);

  const limit = opts.limit ?? PAGE_SIZE;
  const offset = opts.offset ?? (f.page - 1) * PAGE_SIZE;
  const { data, count } = await query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + limit - 1);

  return {
    rows: (data ?? []).map((o) => ({
      ...toBoardOrder(o as unknown as Parameters<typeof toBoardOrder>[0]),
      businessDate: o.business_date,
    })),
    total: count ?? 0,
  };
}

const EXPORT_PAGE = 500;
const EXPORT_MAX = 50_000;

/** Toutes les commandes correspondant aux filtres, page par page (l'API plafonne chaque réponse : on ne tronque jamais en silence). */
export async function searchAllOrders(tenant: { id: string; timezone: string }, f: OrderFilters): Promise<{ rows: OrderRow[]; truncated: boolean }> {
  const rows: OrderRow[] = [];
  for (let offset = 0; offset < EXPORT_MAX; offset += EXPORT_PAGE) {
    const page = await searchOrders(tenant, f, { limit: EXPORT_PAGE, offset });
    rows.push(...page.rows);
    if (page.rows.length < EXPORT_PAGE) return { rows, truncated: false };
  }
  return { rows, truncated: true };
}

/** Totaux de TOUTES les commandes filtrées (pas seulement la page affichée) : ils se recoupent avec le Bilan et avec l'export. */
export async function summarizeFilteredOrders(tenant: { id: string; timezone: string }, f: OrderFilters) {
  const admin = createSupabaseAdminClient();
  const rows: Pick<ReportOrder, 'status' | 'paymentStatus' | 'paymentMethod' | 'totalCents'>[] = [];
  for (let offset = 0; offset < EXPORT_MAX; offset += 1000) {
    const base = admin.from('orders').select('status, payment_status, payment_method, total_cents').eq('tenant_id', tenant.id);
    const { data } = await applyFilters(base, tenant, f).order('id', { ascending: true }).range(offset, offset + 999);
    const page = data ?? [];
    rows.push(
      ...page.map((o) => ({
        status: o.status as ReportOrder['status'],
        paymentStatus: o.payment_status as ReportOrder['paymentStatus'],
        paymentMethod: o.payment_method as ReportOrder['paymentMethod'],
        totalCents: o.total_cents,
      })),
    );
    if (page.length < 1000) break;
  }
  return summarizeOrders(rows);
}
