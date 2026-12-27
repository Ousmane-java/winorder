import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { asLocalized } from './catalog';
import { businessDate } from '@/lib/service';
import type { Localized } from '@/i18n/config';

export { addDays, deltaPercent } from '@/lib/stats-report';
import { addDays } from '@/lib/stats-report';

export type Stats = {
  from: string;
  to: string;
  days: { date: string; revenue: number; orders: number }[];
  totals: { revenue: number; orders: number; average: number };
  previous: { revenue: number; orders: number };
  hours: { hour: number; orders: number; revenue: number }[];
  byMode: { takeaway: { orders: number; revenue: number }; dine_in: { orders: number; revenue: number } };
  byPayment: { counter: { orders: number; revenue: number }; online: { orders: number; revenue: number } };
  /** répartition du jour en cours */
  today: { counter: { orders: number; revenue: number }; online: { orders: number; revenue: number } };
  top: { name: Localized; quantity: number; revenue: number }[];
};

/** Statistiques sur les `days` derniers jours (jour en cours inclus), comparées à la période précédente. */
export async function loadStats(tenantId: string, timeZone: string, days: number): Promise<Stats> {
  const admin = createSupabaseAdminClient();
  const to = businessDate(new Date(), timeZone);
  const from = addDays(to, -(days - 1));
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));

  const [daily, hourly, breakdown, top, prevDaily, todayBreakdown] = await Promise.all([
    admin.rpc('stats_daily', { p_tenant: tenantId, p_from: from, p_to: to }),
    admin.rpc('stats_hourly', { p_tenant: tenantId, p_from: from, p_to: to, p_tz: timeZone }),
    admin.rpc('stats_breakdown', { p_tenant: tenantId, p_from: from, p_to: to }),
    admin.rpc('stats_top_products', { p_tenant: tenantId, p_from: from, p_to: to, p_limit: 10 }),
    admin.rpc('stats_daily', { p_tenant: tenantId, p_from: prevFrom, p_to: prevTo }),
    admin.rpc('stats_breakdown', { p_tenant: tenantId, p_from: to, p_to: to }),
  ]);

  const byDay = new Map((daily.data ?? []).map((r) => [r.day, r]));
  const series = Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i);
    const row = byDay.get(date);
    return { date, revenue: Number(row?.revenue ?? 0), orders: Number(row?.orders ?? 0) };
  });

  const revenue = series.reduce((n, d) => n + d.revenue, 0);
  const orders = series.reduce((n, d) => n + d.orders, 0);

  const hourMap = new Map((hourly.data ?? []).map((r) => [r.hour, r]));
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    orders: Number(hourMap.get(hour)?.orders ?? 0),
    revenue: Number(hourMap.get(hour)?.revenue ?? 0),
  }));

  const byMode = { takeaway: { orders: 0, revenue: 0 }, dine_in: { orders: 0, revenue: 0 } };
  const byPayment = { counter: { orders: 0, revenue: 0 }, online: { orders: 0, revenue: 0 } };
  for (const r of breakdown.data ?? []) {
    const mode = r.dining_mode as keyof typeof byMode;
    const pay = r.payment_method as keyof typeof byPayment;
    if (byMode[mode]) {
      byMode[mode].orders += Number(r.orders);
      byMode[mode].revenue += Number(r.revenue);
    }
    if (byPayment[pay]) {
      byPayment[pay].orders += Number(r.orders);
      byPayment[pay].revenue += Number(r.revenue);
    }
  }

  const today = { counter: { orders: 0, revenue: 0 }, online: { orders: 0, revenue: 0 } };
  for (const r of todayBreakdown.data ?? []) {
    const pay = r.payment_method as keyof typeof today;
    if (today[pay]) {
      today[pay].orders += Number(r.orders);
      today[pay].revenue += Number(r.revenue);
    }
  }

  const prev = (prevDaily.data ?? []).reduce(
    (acc, r) => ({ revenue: acc.revenue + Number(r.revenue), orders: acc.orders + Number(r.orders) }),
    { revenue: 0, orders: 0 },
  );

  return {
    from,
    to,
    days: series,
    totals: { revenue, orders, average: orders > 0 ? Math.round(revenue / orders) : 0 },
    previous: prev,
    hours,
    byMode,
    byPayment,
    today,
    top: (top.data ?? []).map((r) => ({ name: asLocalized(r.name), quantity: Number(r.quantity), revenue: Number(r.revenue) })),
  };
}
