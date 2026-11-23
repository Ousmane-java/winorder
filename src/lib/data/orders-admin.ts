import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { addDays } from './stats';
import { businessDate } from '@/lib/service';
import { toBoardOrder, type BoardOrder } from './board';

export type OrderFilters = {
  range: 'today' | '7d' | '30d' | 'all';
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
  return {
    range: pick(sp.range, ['today', '7d', '30d', 'all'] as const, '7d'),
    status: pick(sp.status, ['all', 'completed', 'cancelled', 'expired', 'active'] as const, 'all'),
    pay: pick(sp.pay, ['all', 'counter', 'online'] as const, 'all'),
    q: (q ?? '').trim().slice(0, 60),
    page: Number.isFinite(page) && page > 0 ? Math.floor(page) : 1,
  };
}

export type OrderRow = BoardOrder & { businessDate: string };

export async function searchOrders(
  tenant: { id: string; timezone: string },
  f: OrderFilters,
  opts: { limit?: number; offset?: number } = {},
): Promise<{ rows: OrderRow[]; total: number }> {
  const admin = createSupabaseAdminClient();
  const today = businessDate(new Date(), tenant.timezone);

  let query = admin.from('orders').select('*, order_items(*)', { count: 'exact' }).eq('tenant_id', tenant.id);
  if (f.range === 'today') query = query.eq('business_date', today);
  else if (f.range === '7d') query = query.gte('business_date', addDays(today, -6));
  else if (f.range === '30d') query = query.gte('business_date', addDays(today, -29));

  if (f.status === 'active') query = query.in('status', ['awaiting_payment', 'preparing', 'ready']);
  else if (f.status !== 'all') query = query.eq('status', f.status);
  if (f.pay !== 'all') query = query.eq('payment_method', f.pay);

  if (f.q) {
    const digits = f.q.replace(/^#/, '');
    if (/^\d+$/.test(digits)) query = query.eq('number', Number(digits));
    else query = query.ilike('customer_name', `%${f.q.replace(/[%_,()]/g, '')}%`);
  }

  const limit = opts.limit ?? PAGE_SIZE;
  const offset = opts.offset ?? (f.page - 1) * PAGE_SIZE;
  const { data, count } = await query.order('created_at', { ascending: false }).range(offset, offset + limit - 1);

  return {
    rows: (data ?? []).map((o) => ({
      ...toBoardOrder(o as unknown as Parameters<typeof toBoardOrder>[0]),
      businessDate: o.business_date,
    })),
    total: count ?? 0,
  };
}
