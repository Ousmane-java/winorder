/**
 * Vérifications du « Bilan du service », de l'export comptable et de « Annuler l'encaissement ».
 * Lancer : npx tsx --conditions=react-server --env-file=.env.local scripts/check-bilan.ts
 * Crée un snack de test (check-bilan), s'en sert, puis le supprime avec toutes ses commandes.
 */
import './local-only';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';
import { businessDate } from '../src/lib/service';
import { csvCell, csvEuros, csvResponse } from '../src/lib/csv';
import { daysCsv, monthsCsv } from '../src/lib/bilan-csv';
import {
  addDays, addMonths, bucketOf, buildReport, comparisonFor, dayPeriod, daysInMonth, deltaPercent, isCollected, monthPeriod, resolvePeriod, summarizeOrders,
  type ReportOrder,
} from '../src/lib/stats-report';
import { mayUncollect, uncollectCore } from '../src/lib/orders/uncollect';
import { loadOrdersBetween, loadServiceReport } from '../src/lib/data/service-report';
import { parseFilters, searchAllOrders, summarizeFilteredOrders } from '../src/lib/data/orders-admin';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const admin = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

let passed = 0;
const ok = (name: string) => {
  console.log(`  ✓ ${name}`);
  passed++;
};
const TZ = 'Europe/Paris';

/* ------------------------------------------------------------------ règles pures (sans base de données) */

function fake(over: Partial<ReportOrder>): ReportOrder {
  return {
    id: 'x', number: 1, businessDate: '2026-11-24', createdAt: '2026-11-24T09:00:00Z', status: 'completed', paymentStatus: 'paid', paymentMethod: 'online', diningMode: 'takeaway',
    subtotalCents: 1000, discountCents: 0, totalCents: 1000, promoCode: null, paidAt: null, readyAt: null, items: [], ...over,
  };
}

function rules() {
  console.log('Règles de calcul du bilan');

  // qui est « encaissé » : payé ET pas annulé
  const table: [ReportOrder['status'], ReportOrder['paymentStatus'], boolean][] = [
    ['preparing', 'paid', true], ['ready', 'paid', true], ['completed', 'paid', true],
    ['awaiting_payment', 'unpaid', false], ['expired', 'unpaid', false], ['cancelled', 'unpaid', false],
    ['cancelled', 'refunded', false], ['expired', 'refunded', false], ['preparing', 'unpaid', false],
  ];
  for (const [status, paymentStatus, expected] of table) assert.equal(isCollected({ status, paymentStatus }), expected, `${status}/${paymentStatus}`);
  ok('« encaissé » = payé et non annulé (9 combinaisons de statuts)');

  // commandé = encaissé + annulé + expiré + en attente (+ anomalies) : l'écart est toujours expliqué au centime près
  const mixed = [
    fake({ id: 'a', totalCents: 1000 }),
    fake({ id: 'b', totalCents: 800, subtotalCents: 900, discountCents: 100, promoCode: 'BIENVENUE', paymentMethod: 'counter', status: 'preparing' }),
    fake({ id: 'c', totalCents: 500, status: 'awaiting_payment', paymentStatus: 'unpaid', paymentMethod: 'counter' }),
    fake({ id: 'd', totalCents: 600, status: 'cancelled', paymentStatus: 'refunded', paymentMethod: 'counter' }),
    fake({ id: 'e', totalCents: 700, status: 'expired', paymentStatus: 'unpaid' }),
    fake({ id: 'f', totalCents: 250, status: 'preparing', paymentStatus: 'unpaid' }), // anomalie
    fake({ id: 'g', totalCents: 900, status: 'cancelled', paymentStatus: 'refunded', paymentMethod: 'online' }),
  ];
  const r = buildReport(mixed, { timeZone: TZ, from: '2026-11-24', to: '2026-11-24' });
  assert.equal(r.ordered.cents, 1000 + 800 + 500 + 600 + 700 + 250 + 900);
  assert.equal(r.collected.cents, 1800);
  assert.equal(r.gap.cents, r.ordered.cents - r.collected.cents);
  assert.equal(r.gap.cents, r.gap.cancelled.cents + r.gap.expired.cents + r.gap.pending.cents + r.gap.anomalies.cents);
  assert.deepEqual([r.gap.cancelled.orders, r.gap.expired.orders, r.gap.pending.orders, r.gap.anomalies.orders], [2, 1, 1, 1]);
  ok('commandé = encaissé + annulé + expiré + en attente + anomalies, au centime près');
  assert.equal(r.collected.grossCents - r.collected.discountCents, r.collected.cents);
  assert.equal(r.discounts.cents, 100);
  assert.deepEqual(r.discounts.codes, [{ code: 'BIENVENUE', orders: 1, cents: 100 }]);
  ok('remises : total avant remises − remises = encaissé ; les codes sont comptés');
  assert.deepEqual([r.refunds.orders, r.refunds.online.cents, r.refunds.counter.cents], [2, 900, 600]);
  ok('remboursements : séparés en ligne (Stripe) et comptoir (à rendre en espèces)');
  assert.equal(r.collected.averageCents, 900);
  assert.equal(bucketOf({ status: 'preparing', paymentStatus: 'unpaid' }), 'anomaly');
  ok('panier moyen arrondi ; une commande préparée mais non payée est signalée « à vérifier »');

  // les ensembles de commandes (liste, export) se recoupent avec le bilan
  const s = summarizeOrders(mixed);
  assert.equal(s.collected.cents, r.collected.cents);
  assert.equal(s.online.cents + s.counter.cents, s.collected.cents);
  assert.equal(s.pending.cents, 500);
  ok('liste et export : mêmes totaux que le bilan');

  // fuseau horaire : la journée change à minuit heure du snack (hiver +1, été +2)
  assert.equal(businessDate(new Date('2026-11-23T22:59:59Z'), TZ), '2026-11-23');
  assert.equal(businessDate(new Date('2026-11-23T23:00:00Z'), TZ), '2026-11-24');
  assert.equal(businessDate(new Date('2026-07-01T21:59:59Z'), TZ), '2026-07-01');
  assert.equal(businessDate(new Date('2026-07-01T22:00:00Z'), TZ), '2026-07-02');
  assert.equal(businessDate(new Date('2026-11-24T03:30:00Z'), 'America/Martinique'), '2026-11-23');
  ok('changement de jour à minuit, heure du restaurant (hiver, été, autre fuseau)');
  const hourOf = (iso: string) => buildReport([fake({ createdAt: iso })], { timeZone: TZ, from: '2026-01-01', to: '2026-12-31' }).hours.findIndex((h) => h.orders === 1);
  const rep = (iso: string, date: string) => buildReport([fake({ createdAt: iso, businessDate: date })], { timeZone: TZ, from: date, to: date }).hours.findIndex((h) => h.orders === 1);
  assert.equal(rep('2026-07-01T22:30:00Z', '2026-07-02'), 0);
  assert.equal(rep('2026-03-29T00:30:00Z', '2026-03-29'), 1);
  assert.equal(rep('2026-03-29T01:30:00Z', '2026-03-29'), 3); // passage à l'heure d'été : 02h n'existe pas
  assert.equal(rep('2026-10-25T00:30:00Z', '2026-10-25'), 2);
  assert.equal(rep('2026-10-25T02:30:00Z', '2026-10-25'), 3); // retour à l'heure d'hiver
  assert.equal(hourOf('2026-11-24T09:00:00Z'), 10);
  ok('heures de pointe : bonnes aussi aux changements d\'heure (mars, octobre)');

  // temps de préparation
  const prep = buildReport(
    [
      fake({ id: '1', paidAt: '2026-11-24T09:00:00Z', readyAt: '2026-11-24T09:10:00Z' }),
      fake({ id: '2', paidAt: '2026-11-24T09:00:00Z', readyAt: '2026-11-24T09:20:00Z' }),
      fake({ id: '3', paidAt: '2026-11-24T09:00:00Z', readyAt: null }),
      fake({ id: '4', paidAt: '2026-11-24T09:30:00Z', readyAt: '2026-11-24T09:00:00Z' }), // incohérent : ignoré
    ],
    { timeZone: TZ, from: '2026-11-24', to: '2026-11-24' },
  ).prep;
  assert.deepEqual([prep.samples, prep.averageMinutes, prep.maxMinutes], [2, 15, 20]);
  ok('temps moyen de préparation : seulement les commandes payées puis prêtes, incohérences ignorées');

  // produits, catégories, choix
  const items = (id: string, name: string, quantity: number, cents: number, opt?: [string, number]) => ({
    productId: id, name: { fr: name }, quantity, lineTotalCents: cents,
    selections: opt ? [{ group: { fr: 'Sauces' }, options: [{ name: { fr: opt[0] }, qty: opt[1] }] }] : [],
  });
  const catalog = {
    categories: [{ id: 'c1', name: { fr: 'Plats' } }],
    products: [
      { id: 'p1', name: { fr: 'Tacos' }, categoryId: 'c1', isAvailable: true },
      { id: 'p2', name: { fr: 'Frites' }, categoryId: 'c1', isAvailable: true },
      { id: 'p3', name: { fr: 'Tiramisu' }, categoryId: 'c1', isAvailable: true },
      { id: 'p4', name: { fr: 'Burger en rupture' }, categoryId: 'c1', isAvailable: false },
    ],
  };
  const sold = buildReport(
    [
      fake({ id: 'a', items: [items('p1', 'Tacos', 1, 800, ['Blanche', 2]), items('p2', 'Frites', 1, 200)] }),
      fake({ id: 'b', items: [items('p2', 'Frites', 2, 300)] }),
      fake({ id: 'c', status: 'cancelled', paymentStatus: 'refunded', items: [items('p3', 'Tiramisu', 5, 1500)] }), // annulée : ne compte pas
    ],
    { timeZone: TZ, from: '2026-11-24', to: '2026-11-24', catalog },
  );
  assert.deepEqual(sold.products.byQuantity.map((p) => [p.name.fr, p.quantity]), [['Frites', 3], ['Tacos', 1]]);
  assert.deepEqual(sold.products.byRevenue.map((p) => [p.name.fr, p.cents]), [['Tacos', 800], ['Frites', 500]]);
  assert.equal(sold.products.flop[0]!.name.fr, 'Tacos');
  assert.deepEqual(sold.products.neverSold.map((p) => p.name.fr), ['Tiramisu']);
  assert.equal(sold.options[0]!.quantity, 2);
  assert.equal(sold.categories[0]!.cents, 1300);
  ok('produits : plus et moins vendus, jamais vendus (disponibles seulement), choix et catégories ; les annulées ne comptent pas');

  // périodes
  const today = '2026-11-24';
  assert.deepEqual(resolvePeriod({}, today), { choice: 'today', period: dayPeriod(today) });
  assert.equal(resolvePeriod({ p: 'yesterday' }, today).period.from, '2026-11-23');
  assert.deepEqual(resolvePeriod({ p: 'month' }, today).period, monthPeriod('2026-11'));
  assert.equal(resolvePeriod({ date: '2026-11-10' }, today).choice, 'date');
  assert.equal(resolvePeriod({ date: today }, today).choice, 'today');
  assert.equal(resolvePeriod({ date: '2026-11-23' }, today).choice, 'yesterday');
  assert.equal(resolvePeriod({ date: '2027-01-01' }, today).choice, 'today'); // jamais dans le futur
  assert.equal(resolvePeriod({ date: '2026-02-30' }, today).choice, 'today'); // date impossible
  assert.equal(resolvePeriod({ month: '2026-10' }, today).choice, 'pick-month');
  assert.equal(resolvePeriod({ month: '2026-11' }, today).choice, 'month');
  assert.equal(resolvePeriod({ month: '2027-01' }, today).choice, 'today');
  assert.equal(resolvePeriod({ month: '2026-13' }, today).choice, 'today');
  assert.equal(resolvePeriod({ date: '2026-11-10', month: '2026-10' }, today).choice, 'date');
  ok('périodes : aujourd\'hui, hier, ce mois, jour et mois précis ; futur et dates impossibles refusés');
  assert.deepEqual([daysInMonth('2028-02'), daysInMonth('2026-02'), addMonths('2026-01', -1), addMonths('2026-12', 1), addDays('2026-12-31', 1)], [29, 28, '2025-12', '2027-01', '2027-01-01']);
  assert.equal(deltaPercent(150, 100), 50);
  assert.equal(deltaPercent(50, 0), null);
  ok('calendrier : années bissextiles, changement d\'année, variation en %');

  // comparaison équitable
  const c1 = comparisonFor(dayPeriod(today), today, 690);
  assert.deepEqual([c1.period.from, c1.cutoff], ['2026-11-23', { date: '2026-11-23', minutes: 690 }]);
  assert.equal(comparisonFor(dayPeriod('2026-11-10'), today, 690).cutoff, null);
  const c2 = comparisonFor(monthPeriod('2026-11'), today, 690);
  assert.deepEqual([c2.period.from, c2.period.to], ['2026-10-01', '2026-10-24']);
  const c3 = comparisonFor(monthPeriod('2026-03'), '2026-03-31', 600);
  assert.equal(c3.period.to, '2026-02-28'); // 31 mars → fin février
  assert.deepEqual([comparisonFor(monthPeriod('2026-10'), today, 0).period.to, comparisonFor(monthPeriod('2026-01'), '2026-02-10', 0).period.from], ['2026-09-30', '2025-12-01']);
  ok('comparaison équitable : hier à la même heure, mêmes jours du mois précédent, mois entier si passé');
  const cut = buildReport(
    [fake({ id: '1', businessDate: '2026-11-23', createdAt: '2026-11-23T08:00:00Z' }), fake({ id: '2', businessDate: '2026-11-23', createdAt: '2026-11-23T12:00:00Z' })],
    { timeZone: TZ, from: '2026-11-23', to: '2026-11-23', cutoff: c1.cutoff },
  );
  assert.equal(cut.collected.orders, 1); // 09h00 gardée, 13h00 écartée (il est 11h30)
  ok('« hier à la même heure » écarte bien les commandes passées après l\'heure actuelle');
}

function csv() {
  console.log('Export comptable');
  assert.equal(csvEuros(0), '0,00');
  assert.equal(csvEuros(5), '0,05');
  assert.equal(csvEuros(1234), '12,34');
  assert.equal(csvEuros(100000), '1000,00');
  assert.equal(csvEuros(-50), '-0,50');
  assert.equal(csvCell('=SUM(A1)'), '"\'=SUM(A1)"');
  assert.equal(csvCell(-5), '"-5"');
  assert.equal(csvCell('dit "oui"'), '"dit ""oui"""');
  ok('euros à virgule décimale, guillemets protégés, formules de tableur neutralisées, négatifs intacts');
  const orders = [
    fake({ id: '1', businessDate: '2026-11-23', totalCents: 1500, subtotalCents: 1500 }),
    fake({ id: '2', businessDate: '2026-11-24', paymentMethod: 'counter', totalCents: 800, subtotalCents: 900, discountCents: 100, promoCode: 'X' }),
    fake({ id: '3', businessDate: '2026-11-24', status: 'cancelled', paymentStatus: 'refunded', totalCents: 600, subtotalCents: 600 }),
  ];
  const rep = buildReport(orders, { timeZone: TZ, from: '2026-11-01', to: '2026-11-30' });
  const lines = daysCsv(rep, '2026-11-24').split('\r\n');
  assert.equal(lines.length, 1 + 24 + 1); // en-tête + 1er au 24 novembre + total (pas de jours futurs)
  const cols = (l: string) => l.split(';').map((c) => c.replace(/^"|"$/g, ''));
  assert.deepEqual(cols(lines[0]!).slice(0, 3), ['Date', 'Commandes encaissées', 'Encaissé en ligne (€)']);
  const total = cols(lines[lines.length - 1]!);
  assert.deepEqual(total.slice(0, 5), ['Total', '2', '15,00', '8,00', '23,00']);
  assert.equal(total[5], '1,00'); // remises
  assert.deepEqual([total[6], total[7], total[8]], ['1', '6,00', '29,00']); // annulations (nombre, €), commandé
  assert.equal(csvEuros(rep.collected.cents), total[4]);
  ok('export par jour : colonnes, total identique au bilan, pas de jours futurs');
  const months = monthsCsv(rep, 2026, '2026-11-24').split('\r\n');
  assert.equal(months.length, 1 + 11 + 1);
  assert.equal(cols(months[months.length - 1]!)[4], '23,00');
  ok('export par mois : 11 mois jusqu\'à novembre + total');
}

async function bom() {
  const res = csvResponse('a;b', 'x.csv');
  const bytes = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.match(res.headers.get('content-type') ?? '', /utf-8/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  ok('fichier CSV en UTF-8 avec BOM, jamais mis en cache');
}

/* ------------------------------------------------------------------ avec la base de données */

type Seed = {
  date: string;
  at: string;
  status: ReportOrder['status'];
  pay: ReportOrder['paymentStatus'];
  method: 'counter' | 'online';
  sub: number;
  disc?: number;
  promo?: string;
  paid?: string;
  ready?: string;
  items?: { productId: string | null; name: string; qty: number; cents: number; sauce?: [string, number] }[];
};

async function database() {
  console.log('Avec la base de données');
  await admin.from('tenants').delete().eq('slug', 'check-bilan');
  const { data: tenant } = await admin.from('tenants').insert({ slug: 'check-bilan', name: 'Test bilan', status: 'live' }).select('id, timezone').single();
  const t = { id: tenant!.id, timezone: tenant!.timezone };
  assert.equal(t.timezone, TZ);
  try {
    const { data: cat } = await admin.from('categories').insert({ tenant_id: t.id, name: { fr: 'Plats' } }).select('id').single();
    const prod = async (fr: string, available = true) =>
      (await admin.from('products').insert({ tenant_id: t.id, category_id: cat!.id, name: { fr }, price_cents: 800, is_available: available }).select('id').single()).data!.id;
    const tacos = await prod('Tacos');
    const frites = await prod('Frites');
    await prod('Tiramisu');
    await prod('Burger en rupture', false);

    let counter = 0;
    const seed = async (o: Seed) => {
      counter += 1;
      const { data, error } = await admin
        .from('orders')
        .insert({
          tenant_id: t.id, business_date: o.date, number: counter, customer_name: 'Test', dining_mode: 'takeaway', payment_method: o.method, payment_status: o.pay, status: o.status,
          subtotal_cents: o.sub, discount_cents: o.disc ?? 0, total_cents: o.sub - (o.disc ?? 0), promo_code: o.promo ?? null, created_at: o.at, paid_at: o.paid ?? null, ready_at: o.ready ?? null,
        })
        .select('id')
        .single();
      assert.ok(!error, error?.message);
      if (o.items?.length) {
        const { error: e2 } = await admin.from('order_items').insert(
          o.items.map((i) => ({
            order_id: data!.id, tenant_id: t.id, product_id: i.productId, product_name: { fr: i.name }, quantity: i.qty, unit_price_cents: Math.round(i.cents / i.qty), line_total_cents: i.cents,
            selections: i.sauce ? [{ group: { fr: 'Sauces' }, options: [{ name: { fr: i.sauce[0] }, qty: i.sauce[1], price_cents: 0 }] }] : [],
          })),
        );
        assert.ok(!e2, e2?.message);
      }
      return data!.id;
    };

    // « maintenant » = 24 novembre 2026, 11h30 à Paris
    const now = new Date('2026-11-24T10:30:00Z');
    // aujourd'hui
    await seed({ date: '2026-11-24', at: '2026-11-24T08:00:00Z', status: 'completed', pay: 'paid', method: 'online', sub: 1000, paid: '2026-11-24T08:01:00Z', ready: '2026-11-24T08:11:00Z', items: [{ productId: tacos, name: 'Tacos', qty: 1, cents: 800, sauce: ['Blanche', 2] }, { productId: frites, name: 'Frites', qty: 1, cents: 200 }] });
    await seed({ date: '2026-11-24', at: '2026-11-24T09:00:00Z', status: 'preparing', pay: 'paid', method: 'counter', sub: 900, disc: 100, promo: 'BIENVENUE', paid: '2026-11-24T09:05:00Z', items: [{ productId: tacos, name: 'Tacos', qty: 1, cents: 900 }] });
    await seed({ date: '2026-11-24', at: '2026-11-24T09:30:00Z', status: 'awaiting_payment', pay: 'unpaid', method: 'counter', sub: 500 });
    await seed({ date: '2026-11-24', at: '2026-11-24T09:40:00Z', status: 'cancelled', pay: 'refunded', method: 'counter', sub: 600 });
    // paiement en ligne jamais terminé : ne compte nulle part
    await seed({ date: '2026-11-24', at: '2026-11-24T09:50:00Z', status: 'expired', pay: 'unpaid', method: 'online', sub: 700 });
    // 00h00 passées à Paris : appartient bien au 24
    await seed({ date: '2026-11-24', at: '2026-11-23T23:00:30Z', status: 'completed', pay: 'paid', method: 'counter', sub: 300, items: [{ productId: frites, name: 'Frites', qty: 2, cents: 300 }] });
    // hier
    await seed({ date: '2026-11-23', at: '2026-11-23T08:00:00Z', status: 'completed', pay: 'paid', method: 'online', sub: 1500 });
    await seed({ date: '2026-11-23', at: '2026-11-23T12:00:00Z', status: 'completed', pay: 'paid', method: 'counter', sub: 2000 });
    await seed({ date: '2026-11-23', at: '2026-11-23T22:59:30Z', status: 'completed', pay: 'paid', method: 'counter', sub: 400 }); // 23h59 : encore le 23
    // mois précédent
    await seed({ date: '2026-10-05', at: '2026-10-05T10:00:00Z', status: 'completed', pay: 'paid', method: 'online', sub: 1000 });
    await seed({ date: '2026-10-24', at: '2026-10-24T10:00:00Z', status: 'completed', pay: 'paid', method: 'counter', sub: 2000 });
    await seed({ date: '2026-10-30', at: '2026-10-30T10:00:00Z', status: 'completed', pay: 'paid', method: 'counter', sub: 500 });

    // ---- aujourd'hui / hier / ce mois
    const today = await loadServiceReport(t, {}, now);
    assert.equal(today.choice, 'today');
    assert.deepEqual([today.report.collected.cents, today.report.collected.orders], [2100, 3]);
    assert.equal(today.report.ordered.cents, 3200);
    assert.equal(today.report.gap.cents, 1100);
    assert.deepEqual([today.report.gap.cancelled.cents, today.report.gap.expired.cents, today.report.gap.pending.cents], [600, 0, 500]);
    assert.deepEqual([today.report.byPayment.online.cents, today.report.byPayment.counter.cents], [1000, 1100]);
    assert.equal(today.report.discounts.cents, 100);
    assert.equal(today.report.prep.averageMinutes, 10);
    assert.equal(today.report.hours[0]!.orders, 1); // la commande de 00h00 locale
    assert.equal(today.previous.collected.cents, 1500); // hier à la même heure (11h30) : 13h00 et 23h59 écartées
    ok('aujourd\'hui : encaissé, écart expliqué, remises, préparation, minuit, comparaison à la même heure');
    const yesterday = await loadServiceReport(t, { p: 'yesterday' }, now);
    assert.equal(yesterday.report.collected.cents, 3900);
    assert.equal(yesterday.previous.collected.cents, 0);
    ok('hier : 3 commandes, dont celle de 23h59 qui reste au 23');
    const month = await loadServiceReport(t, { p: 'month' }, now);
    assert.equal(month.report.collected.cents, 6000);
    assert.equal(month.previous.collected.cents, 3000); // 1er au 24 octobre (le 30 est écarté)
    assert.equal(month.report.days.length, 30);
    ok('ce mois : 6 000 € encaissés, comparés aux mêmes jours d\'octobre (3 000 €)');
    const pickedDay = await loadServiceReport(t, { date: '2026-10-05' }, now);
    assert.equal(pickedDay.choice, 'date');
    assert.equal(pickedDay.report.collected.cents, 1000);
    const pickedMonth = await loadServiceReport(t, { month: '2026-10' }, now);
    assert.deepEqual([pickedMonth.choice, pickedMonth.report.collected.cents], ['pick-month', 3500]);
    ok('un jour précis et un mois précis');

    // ---- recoupement avec la Vue d'ensemble (fonctions SQL), la liste des commandes et l'export
    const month1 = '2026-11-01';
    const month2 = '2026-11-30';
    const daily = await admin.rpc('stats_daily', { p_tenant: t.id, p_from: month1, p_to: month2 });
    for (const d of month.report.days) {
      const row = (daily.data ?? []).find((r) => r.day === d.date);
      assert.equal(Number(row?.revenue ?? 0), d.collectedCents, `jour ${d.date}`);
      assert.equal(Number(row?.orders ?? 0), d.orders, `jour ${d.date}`);
    }
    const breakdown = await admin.rpc('stats_breakdown', { p_tenant: t.id, p_from: month1, p_to: month2 });
    const sqlOnline = (breakdown.data ?? []).filter((r) => r.payment_method === 'online').reduce((n, r) => n + Number(r.revenue), 0);
    assert.equal(sqlOnline, month.report.byPayment.online.cents);
    const hourly = await admin.rpc('stats_hourly', { p_tenant: t.id, p_from: month1, p_to: month2, p_tz: TZ });
    for (const h of month.report.hours) assert.equal(Number((hourly.data ?? []).find((r) => r.hour === h.hour)?.orders ?? 0), h.orders, `heure ${h.hour}`);
    const top = await admin.rpc('stats_top_products', { p_tenant: t.id, p_from: month1, p_to: month2, p_limit: 10 });
    assert.equal(Number((top.data ?? []).find((r) => (r.name as { fr: string }).fr === 'Tacos')?.revenue), month.report.products.byRevenue.find((p) => p.name.fr === 'Tacos')!.cents);
    ok('le bilan et la Vue d\'ensemble (SQL : jours, heures, paiements, produits) donnent exactement les mêmes chiffres');

    const filters = parseFilters({ from: month1, to: month2 });
    assert.equal(filters.range, 'custom');
    const summary = await summarizeFilteredOrders(t, filters);
    assert.deepEqual([summary.collected.cents, summary.collected.orders, summary.count], [6000, 6, 8]);
    const all = await searchAllOrders(t, filters);
    assert.equal(all.rows.length, 8);
    assert.equal(all.rows.filter((o) => isCollected(o)).reduce((n, o) => n + o.totalCents, 0), month.report.collected.cents);
    assert.equal(parseFilters({ from: month1, to: month2, range: '7d' }).range, '7d');
    ok('liste des commandes et export : 8 commandes (le paiement en ligne abandonné n’y est pas), 6 000 € encaissés, identique au bilan');

    // ---- pagination : un gros mois n'est jamais tronqué à 1 000 lignes
    const rows = Array.from({ length: 1100 }, (_, i) => ({
      tenant_id: t.id, business_date: '2026-09-01', number: i + 1, customer_name: 'Test', dining_mode: 'takeaway', payment_method: 'counter', payment_status: 'paid', status: 'completed',
      subtotal_cents: 100, discount_cents: 0, total_cents: 100, created_at: '2026-09-01T10:00:00Z',
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await admin.from('orders').insert(rows.slice(i, i + 500));
      assert.ok(!error, error?.message);
    }
    const big = await loadOrdersBetween(t.id, '2026-09-01', '2026-09-01', false);
    assert.equal(big.length, 1100);
    assert.equal(buildReport(big, { timeZone: TZ, from: '2026-09-01', to: '2026-09-01' }).collected.cents, 110000);
    const bigSql = await admin.rpc('stats_daily', { p_tenant: t.id, p_from: '2026-09-01', p_to: '2026-09-01' });
    assert.equal(Number(bigSql.data?.[0]?.revenue), 110000);
    const bigAll = await searchAllOrders(t, parseFilters({ from: '2026-09-01', to: '2026-09-01' }));
    assert.equal(bigAll.rows.length, 1100);
    ok('1 100 commandes : ni le bilan ni l\'export ne sont tronqués à 1 000 lignes');

    // ---- isolation : un autre snack ne voit rien
    const { data: other } = await admin.from('tenants').select('id').eq('slug', 'demo').single();
    const foreign = await loadOrdersBetween(other!.id, '2026-09-01', '2026-09-01', false);
    assert.equal(foreign.filter((o) => o.id === big[0]!.id).length, 0);
    ok('chaque restaurant ne voit que ses propres commandes');

    // ---- annuler l'encaissement
    const mk = (status: ReportOrder['status'], pay: ReportOrder['paymentStatus'], method: 'counter' | 'online') =>
      seed({ date: '2026-11-24', at: '2026-11-24T09:00:00Z', status, pay, method, sub: 1000, paid: '2026-11-24T09:01:00Z', ready: status === 'ready' ? '2026-11-24T09:10:00Z' : undefined });
    const c1 = await mk('preparing', 'paid', 'counter');
    const c2 = await mk('ready', 'paid', 'counter');
    const c3 = await mk('completed', 'paid', 'counter');
    const c4 = await mk('preparing', 'paid', 'online');
    const c5 = await mk('awaiting_payment', 'unpaid', 'counter');
    const c6 = await mk('cancelled', 'refunded', 'counter');
    const user = (await admin.from('tenant_members').select('user_id').limit(1)).data?.[0]?.user_id ?? null;
    const run = (id: string, tenantId = t.id) => uncollectCore(admin, { tenantId, orderId: id, userId: user });
    const collectedNow = async () => (await loadServiceReport(t, {}, now)).report.collected.cents;
    const before = await collectedNow();
    const state = async (id: string) => (await admin.from('orders').select('status, payment_status, paid_at, ready_at').eq('id', id).single()).data!;

    const res1 = await run(c1);
    assert.equal(res1.ok, true);
    assert.equal(res1.ok && res1.from, 'preparing');
    assert.deepEqual(Object.values(await state(c1)), ['awaiting_payment', 'unpaid', null, null]);
    const res2 = await run(c2);
    assert.equal(res2.ok && res2.from, 'ready');
    assert.deepEqual(Object.values(await state(c2)), ['awaiting_payment', 'unpaid', null, null]); // « prête » est aussi effacé
    ok('encaissement annulé : la commande redevient « à encaisser », sans date de paiement ni de « prête »');

    assert.equal(await collectedNow(), before - 2000);
    ok('une commande dont l\'encaissement est annulé sort aussitôt des chiffres');

    const ev = await admin.from('order_events').select('type, user_id').eq('order_id', c1);
    assert.equal(ev.data?.filter((e) => e.type === 'uncollected').length, 1);
    assert.equal(ev.data?.find((e) => e.type === 'uncollected')?.user_id, user);
    ok('l\'annulation est tracée : événement de la commande avec la personne qui l\'a faite');

    // ce qui reste interdit
    assert.deepEqual(await run(c3), { ok: false, error: 'invalid' }); // déjà remise
    assert.deepEqual(await run(c4), { ok: false, error: 'invalid' }); // payée EN LIGNE : jamais
    assert.deepEqual(await run(c5), { ok: false, error: 'stale' }); // pas encore encaissée
    assert.deepEqual(await run(c6), { ok: false, error: 'invalid' }); // annulée
    assert.deepEqual(await run(c1), { ok: false, error: 'stale' }); // déjà annulée : pas de double clic
    assert.deepEqual(Object.values(await state(c4)), ['preparing', 'paid', '2026-11-24T09:01:00+00:00', null]);
    assert.equal((await state(c3)).status, 'completed');
    ok('refusé : déjà remise, payée en ligne (l\'argent est chez Stripe, elle reste payée), annulée, pas encore encaissée, double clic');
    assert.deepEqual(await run(c2, other!.id), { ok: false, error: 'stale' });
    assert.deepEqual(await run('00000000-0000-4000-8000-000000000000'), { ok: false, error: 'stale' });
    ok('on ne peut pas toucher la commande d\'un autre restaurant, ni une commande inexistante');

    assert.deepEqual([mayUncollect('manager'), mayUncollect('staff'), mayUncollect('operator')], [true, false, false]);
    ok('droits : seul le gérant peut annuler un encaissement (ni l\'équipe, ni l\'opérateur)');
  } finally {
    await admin.from('tenants').delete().eq('slug', 'check-bilan');
  }
}

async function main() {
  rules();
  csv();
  await bom();
  await database();
  console.log(`\n${passed} vérifications réussies.`);
}

main().catch(async (e) => {
  await admin.from('tenants').delete().eq('slug', 'check-bilan');
  console.error('\nÉCHEC :', e instanceof Error ? e.message : e);
  process.exit(1);
});

