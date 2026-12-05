/**
 * Moteur de calcul du « Bilan du service » (pur : aucune base de données, aucun effet de bord, donc entièrement testable).
 *
 * UNE SEULE définition de « encaissé », utilisée partout (Vue d'ensemble, Rapports, Bilan, listes, exports) :
 *   une commande est encaissée quand elle est PAYÉE (en ligne : vérifié par Stripe ; au comptoir : clic « Encaisser » de l'équipe)
 *   et pas annulée, c'est-à-dire payment_status = 'paid' ET status ∈ {preparing, ready, completed}.
 * Le montant encaissé est le total de la commande (déjà remisé). Le jour d'une commande est sa `business_date`
 * (jour calendaire dans le fuseau du snack, au moment de la commande).
 */
import type { Localized } from '@/i18n/config';
import { localParts } from '@/lib/service';

export type OrderStatus = 'awaiting_payment' | 'preparing' | 'ready' | 'completed' | 'cancelled' | 'expired';

export type ReportItem = {
  productId: string | null;
  name: Localized;
  quantity: number;
  lineTotalCents: number;
  selections: { group: Localized; options: { name: Localized; qty: number }[] }[];
};

export type ReportOrder = {
  id: string;
  number: number;
  businessDate: string;
  createdAt: string;
  status: OrderStatus;
  paymentStatus: 'unpaid' | 'paid' | 'refunded';
  paymentMethod: 'counter' | 'online';
  diningMode: 'takeaway' | 'dine_in';
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  promoCode: string | null;
  paidAt: string | null;
  readyAt: string | null;
  items: ReportItem[];
};

/* ------------------------------------------------------------------ règles de base */

export const COLLECTED_STATUSES: readonly OrderStatus[] = ['preparing', 'ready', 'completed'];

/** Cette commande compte-t-elle dans le chiffre d'affaires ENCAISSÉ ? */
export function isCollected(o: { paymentStatus: string; status: OrderStatus }): boolean {
  return o.paymentStatus === 'paid' && COLLECTED_STATUSES.includes(o.status);
}

export type Bucket = 'collected' | 'cancelled' | 'expired' | 'pending' | 'anomaly';

/**
 * Où va chaque commande : encaissée, annulée, expirée (jamais réglée ou jamais récupérée), en attente d'encaissement,
 * ou « anomalie » (préparée mais non payée : ne devrait jamais arriver, signalée au gérant).
 * Exhaustif : commandé = encaissé + annulé + expiré + en attente + anomalies, toujours.
 */
export function bucketOf(o: { paymentStatus: string; status: OrderStatus }): Bucket {
  if (isCollected(o)) return 'collected';
  if (o.status === 'cancelled') return 'cancelled';
  if (o.status === 'expired') return 'expired';
  if (o.status === 'awaiting_payment') return 'pending';
  return 'anomaly';
}

/* ------------------------------------------------------------------ dates */

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const YM = /^\d{4}-\d{2}$/;

export const isYmd = (v: unknown): v is string => typeof v === 'string' && YMD.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
export const isYm = (v: unknown): v is string => typeof v === 'string' && YM.test(v) && Number(v.slice(5)) >= 1 && Number(v.slice(5)) <= 12;

export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysInMonth(ym: string): number {
  return new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
}

export function addMonths(ym: string, n: number): string {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

export function deltaPercent(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/* ------------------------------------------------------------------ périodes */

export type Period = { kind: 'day' | 'month'; from: string; to: string };

export const dayPeriod = (ymd: string): Period => ({ kind: 'day', from: ymd, to: ymd });
export const monthPeriod = (ym: string): Period => ({ kind: 'month', from: `${ym}-01`, to: `${ym}-${String(daysInMonth(ym)).padStart(2, '0')}` });

export type PeriodChoice = 'today' | 'yesterday' | 'month' | 'date' | 'pick-month';

/** Lit la période demandée (jamais dans le futur) ; `today` = jour calendaire du snack. */
export function resolvePeriod(input: { p?: string | null; date?: string | null; month?: string | null }, today: string): { choice: PeriodChoice; period: Period } {
  const thisMonth = today.slice(0, 7);
  if (isYmd(input.date) && input.date <= today) {
    if (input.date === today) return { choice: 'today', period: dayPeriod(today) };
    if (input.date === addDays(today, -1)) return { choice: 'yesterday', period: dayPeriod(input.date) };
    return { choice: 'date', period: dayPeriod(input.date) };
  }
  if (isYm(input.month) && input.month <= thisMonth) {
    if (input.month === thisMonth) return { choice: 'month', period: monthPeriod(thisMonth) };
    return { choice: 'pick-month', period: monthPeriod(input.month) };
  }
  if (input.p === 'yesterday') return { choice: 'yesterday', period: dayPeriod(addDays(today, -1)) };
  if (input.p === 'month') return { choice: 'month', period: monthPeriod(thisMonth) };
  return { choice: 'today', period: dayPeriod(today) };
}

export type Comparison = {
  period: Period;
  /** ne garder, ce jour-là, que les commandes passées avant cette heure (minutes depuis minuit) : « à la même heure » */
  cutoff: { date: string; minutes: number } | null;
  label: string;
};

const MONTHS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const dayLabel = (ymd: string) => `${Number(ymd.slice(8))} ${MONTHS_FR[Number(ymd.slice(5, 7)) - 1]}`;
export const monthLabel = (ym: string) => `${MONTHS_FR[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/**
 * Période de comparaison équitable :
 * - aujourd'hui (journée en cours) → hier jusqu'à la même heure ;
 * - un jour passé → la veille, en entier ;
 * - ce mois (en cours) → les mêmes jours du mois précédent (1er au même quantième) ;
 * - un mois passé → le mois précédent, en entier.
 */
export function comparisonFor(period: Period, today: string, nowMinutes: number): Comparison {
  if (period.kind === 'day') {
    const prev = addDays(period.from, -1);
    if (period.from === today) return { period: dayPeriod(prev), cutoff: { date: prev, minutes: nowMinutes }, label: 'hier à la même heure' };
    return { period: dayPeriod(prev), cutoff: null, label: `la veille (${dayLabel(prev)})` };
  }
  const ym = period.from.slice(0, 7);
  const prevYm = addMonths(ym, -1);
  if (ym === today.slice(0, 7)) {
    const last = Math.min(Number(today.slice(8)), daysInMonth(prevYm));
    const to = `${prevYm}-${String(last).padStart(2, '0')}`;
    return { period: { kind: 'month', from: `${prevYm}-01`, to }, cutoff: null, label: `${dayLabel(`${prevYm}-01`)} au ${dayLabel(to)}` };
  }
  return { period: monthPeriod(prevYm), cutoff: null, label: monthLabel(prevYm) };
}

/* ------------------------------------------------------------------ calcul du bilan */

type Money = { orders: number; cents: number };
const money = (): Money => ({ orders: 0, cents: 0 });
const add = (m: Money, cents: number) => {
  m.orders += 1;
  m.cents += cents;
};

export type ProductRow = { key: string; name: Localized; quantity: number; cents: number; categoryId: string | null };
export type CatalogInfo = {
  products: { id: string; name: Localized; categoryId: string; isAvailable: boolean }[];
  categories: { id: string; name: Localized }[];
};

export type DayRow = {
  date: string;
  orders: number;
  collectedCents: number;
  onlineCents: number;
  counterCents: number;
  discountCents: number;
  cancelled: Money;
  orderedCents: number;
};

export type Report = {
  from: string;
  to: string;
  ordered: Money;
  collected: Money & { grossCents: number; discountCents: number; averageCents: number };
  gap: { cents: number; cancelled: Money; expired: Money; pending: Money; anomalies: Money };
  /** argent rendu : commandes payées puis annulées (en ligne : remboursé par Stripe ; comptoir : à rendre en espèces) */
  refunds: Money & { online: Money; counter: Money };
  discounts: { orders: number; cents: number; codes: { code: string; orders: number; cents: number }[] };
  byPayment: { online: Money; counter: Money };
  byMode: { takeaway: Money; dine_in: Money };
  days: DayRow[];
  hours: { hour: number; orders: number; cents: number }[];
  prep: { samples: number; averageMinutes: number | null; maxMinutes: number | null };
  products: { byQuantity: ProductRow[]; byRevenue: ProductRow[]; flop: ProductRow[]; neverSold: { name: Localized; categoryName: Localized | null }[] };
  categories: { id: string | null; name: Localized | null; quantity: number; cents: number }[];
  options: { group: Localized; name: Localized; quantity: number }[];
};

export type ReportContext = {
  timeZone: string;
  from: string;
  to: string;
  catalog?: CatalogInfo;
  cutoff?: { date: string; minutes: number } | null;
  /** nombre de lignes dans les classements */
  limit?: number;
};

function localHour(iso: string, timeZone: string): number {
  return Math.floor(localParts(new Date(iso), timeZone).minutes / 60);
}

export function buildReport(allOrders: ReportOrder[], ctx: ReportContext): Report {
  const limit = ctx.limit ?? 10;
  const orders = allOrders.filter((o) => {
    if (o.businessDate < ctx.from || o.businessDate > ctx.to) return false;
    if (ctx.cutoff && o.businessDate === ctx.cutoff.date && localParts(new Date(o.createdAt), ctx.timeZone).minutes > ctx.cutoff.minutes) return false;
    return true;
  });

  const ordered = money();
  const collected = { ...money(), grossCents: 0, discountCents: 0, averageCents: 0 };
  const gap = { cents: 0, cancelled: money(), expired: money(), pending: money(), anomalies: money() };
  const refunds = { ...money(), online: money(), counter: money() };
  const discountCodes = new Map<string, { orders: number; cents: number }>();
  const discounts = { orders: 0, cents: 0 };
  const byPayment = { online: money(), counter: money() };
  const byMode = { takeaway: money(), dine_in: money() };
  const days = new Map<string, DayRow>(
    eachDay(ctx.from, ctx.to).map((date) => [date, { date, orders: 0, collectedCents: 0, onlineCents: 0, counterCents: 0, discountCents: 0, cancelled: money(), orderedCents: 0 }]),
  );
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0, cents: 0 }));
  const prepMinutes: number[] = [];
  const productMap = new Map<string, ProductRow>();
  const optionMap = new Map<string, { group: Localized; name: Localized; quantity: number }>();

  const productCategory = new Map((ctx.catalog?.products ?? []).map((p) => [p.id, p.categoryId]));

  for (const o of orders) {
    add(ordered, o.totalCents);
    const day = days.get(o.businessDate);
    if (day) day.orderedCents += o.totalCents;

    if (o.paymentStatus === 'refunded') {
      add(refunds, o.totalCents);
      add(o.paymentMethod === 'online' ? refunds.online : refunds.counter, o.totalCents);
    }

    const bucket = bucketOf(o);
    if (bucket !== 'collected') {
      gap.cents += o.totalCents;
      if (bucket === 'cancelled') {
        add(gap.cancelled, o.totalCents);
        if (day) add(day.cancelled, o.totalCents);
      } else if (bucket === 'expired') add(gap.expired, o.totalCents);
      else if (bucket === 'pending') add(gap.pending, o.totalCents);
      else add(gap.anomalies, o.totalCents);
      continue;
    }

    // ---- commande encaissée
    add(collected, o.totalCents);
    collected.grossCents += o.subtotalCents;
    collected.discountCents += o.discountCents;
    add(byPayment[o.paymentMethod], o.totalCents);
    add(byMode[o.diningMode], o.totalCents);
    if (day) {
      day.orders += 1;
      day.collectedCents += o.totalCents;
      day.discountCents += o.discountCents;
      if (o.paymentMethod === 'online') day.onlineCents += o.totalCents;
      else day.counterCents += o.totalCents;
    }
    const h = hours[localHour(o.createdAt, ctx.timeZone)];
    if (h) {
      h.orders += 1;
      h.cents += o.totalCents;
    }
    if (o.discountCents > 0) {
      discounts.orders += 1;
      discounts.cents += o.discountCents;
      if (o.promoCode) {
        const c = discountCodes.get(o.promoCode) ?? { orders: 0, cents: 0 };
        c.orders += 1;
        c.cents += o.discountCents;
        discountCodes.set(o.promoCode, c);
      }
    }
    if (o.paidAt && o.readyAt) {
      const minutes = (new Date(o.readyAt).getTime() - new Date(o.paidAt).getTime()) / 60_000;
      if (minutes >= 0 && minutes < 24 * 60) prepMinutes.push(minutes);
    }
    for (const item of o.items) {
      const key = item.productId ?? `nom:${item.name.fr}`;
      const row = productMap.get(key) ?? { key, name: item.name, quantity: 0, cents: 0, categoryId: item.productId ? productCategory.get(item.productId) ?? null : null };
      row.quantity += item.quantity;
      row.cents += item.lineTotalCents;
      productMap.set(key, row);
      for (const sel of item.selections) {
        for (const opt of sel.options) {
          const ok = `${sel.group.fr}|${opt.name.fr}`;
          const cur = optionMap.get(ok) ?? { group: sel.group, name: opt.name, quantity: 0 };
          cur.quantity += opt.qty * item.quantity;
          optionMap.set(ok, cur);
        }
      }
    }
  }

  collected.averageCents = collected.orders > 0 ? Math.round(collected.cents / collected.orders) : 0;

  const rows = [...productMap.values()];
  const byQuantity = [...rows].sort((a, b) => b.quantity - a.quantity || b.cents - a.cents || a.key.localeCompare(b.key)).slice(0, limit);
  const byRevenue = [...rows].sort((a, b) => b.cents - a.cents || b.quantity - a.quantity || a.key.localeCompare(b.key)).slice(0, limit);
  const flop = [...rows].sort((a, b) => a.quantity - b.quantity || a.cents - b.cents || a.key.localeCompare(b.key)).slice(0, 5);

  const soldIds = new Set(rows.map((r) => r.key));
  const catName = new Map((ctx.catalog?.categories ?? []).map((c) => [c.id, c.name]));
  const neverSold = (ctx.catalog?.products ?? [])
    .filter((p) => p.isAvailable && !soldIds.has(p.id))
    .map((p) => ({ name: p.name, categoryName: catName.get(p.categoryId) ?? null }))
    .slice(0, 12);

  const catMap = new Map<string, { id: string | null; name: Localized | null; quantity: number; cents: number }>();
  for (const r of rows) {
    const id = r.categoryId;
    const key = id ?? 'autre';
    const cur = catMap.get(key) ?? { id, name: id ? catName.get(id) ?? null : null, quantity: 0, cents: 0 };
    cur.quantity += r.quantity;
    cur.cents += r.cents;
    catMap.set(key, cur);
  }

  return {
    from: ctx.from,
    to: ctx.to,
    ordered,
    collected,
    gap,
    refunds,
    discounts: { ...discounts, codes: [...discountCodes.entries()].map(([code, v]) => ({ code, ...v })).sort((a, b) => b.cents - a.cents).slice(0, 5) },
    byPayment,
    byMode,
    days: [...days.values()],
    hours,
    prep: {
      samples: prepMinutes.length,
      averageMinutes: prepMinutes.length ? Math.round((prepMinutes.reduce((n, m) => n + m, 0) / prepMinutes.length) * 10) / 10 : null,
      maxMinutes: prepMinutes.length ? Math.round(Math.max(...prepMinutes)) : null,
    },
    products: { byQuantity, byRevenue, flop, neverSold },
    categories: [...catMap.values()].sort((a, b) => b.cents - a.cents),
    options: [...optionMap.values()].sort((a, b) => b.quantity - a.quantity || a.name.fr.localeCompare(b.name.fr)).slice(0, limit),
  };
}

/** Totaux d'un ensemble de commandes (utilisés par les listes et les exports pour se recouper avec le Bilan). */
export function summarizeOrders(orders: Pick<ReportOrder, 'status' | 'paymentStatus' | 'paymentMethod' | 'totalCents'>[]) {
  const s = { count: orders.length, orderedCents: 0, collected: money(), online: money(), counter: money(), pending: money() };
  for (const o of orders) {
    s.orderedCents += o.totalCents;
    if (isCollected(o)) {
      add(s.collected, o.totalCents);
      add(o.paymentMethod === 'online' ? s.online : s.counter, o.totalCents);
    } else if (o.status === 'awaiting_payment') add(s.pending, o.totalCents);
  }
  return s;
}
