/**
 * Vérifications du parcours de commande renforcé (base LOCALE) : créneaux et capacité, numéro de table,
 * annulation par le client, « Recommander », estimation selon la charge de la cuisine.
 * Lancer : npx tsx --conditions=react-server --env-file=.env.local scripts/check-commande.ts
 * Le script crée son PROPRE snack de test (`check-commande`) et le supprime à la fin : il ne touche pas au snack de démo.
 */
import './local-only';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';
import { fetchCatalog } from '../src/lib/data/catalog';
import { applySnackTemplate } from '../src/lib/templates/snack';
import { toPublicTenant } from '../src/lib/data/tenant';
import { defaultSelections } from '../src/lib/catalog/pricing';
import type { LineConfig } from '../src/lib/catalog/types';
import { createOrder } from '../src/lib/orders/create';
import { deviceStates, setOrderDeviceBlocked } from '../src/lib/orders/block';
import { cancelOrderByCustomer, canCustomerCancel } from '../src/lib/orders/cancel';
import { getPreorderSlots, getSlots } from '../src/lib/data/schedule';
import { getKitchenLoad } from '../src/lib/data/kitchen-load';
import { getServiceInfo } from '../src/lib/data/service-info';
import { expireStaleOrders } from '../src/lib/data/board';
import { payDemo } from '../src/lib/payments/orders';
import { cleanTableLabel, computePreorderSlots, computeSlots, findSlot, isUpcoming, onlineCancelOpen, preorderPayments } from '../src/lib/schedule';
import { switchToCounter } from '../src/lib/payments/orders';
import { businessDate, estimateKitchen, formatWhen, localParts } from '../src/lib/service';
import { classifyReorder, historyStore, MAX_HISTORY, rememberOrder } from '../src/lib/order-history';

// Ces vérifications utilisent la fausse carte : jamais Stripe, même si des clés sont dans .env.local.
process.env.STRIPE_SECRET_KEY = '';
process.env.PAYMENTS_MODE = 'demo';

const admin = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let passed = 0;
const ok = (name: string) => {
  console.log(`  ✓ ${name}`);
  passed++;
};

const ALL_DAYS = { mon: [['00:00', '23:59']], tue: [['00:00', '23:59']], wed: [['00:00', '23:59']], thu: [['00:00', '23:59']], fri: [['00:00', '23:59']], sat: [['00:00', '23:59']], sun: [['00:00', '23:59']] };
const TZ = 'Europe/Paris';

/* ------------------------------------------------------------------ logique pure */

function pure() {
  console.log('Créneaux, estimation et règles (sans base)');
  const hours = { mon: [['11:00', '14:00'], ['18:00', '22:00']] as [string, string][] };
  // lundi 7 décembre 2026, 11h10 à Paris (10h10 UTC)
  const now = new Date('2026-12-07T10:10:00Z');
  const base = { now, timeZone: TZ, hours, closures: [], slotMinutes: 15, minLeadMinutes: 20, capacity: 2, usage: {} as Record<string, number> };

  const slots = computeSlots(base);
  const label = (iso: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  assert.equal(label(slots[0]!.start), '11:30', 'premier créneau = maintenant + 20 min, arrondi au quart d’heure suivant');
  assert.ok(slots.every((s) => Date.parse(s.start) > now.getTime()), 'aucun créneau dans le passé');
  ok('le premier créneau respecte le délai minimum et la grille de 15 minutes');

  const labels = slots.map((s) => label(s.start));
  assert.ok(!labels.includes('14:00') && !labels.includes('16:00'), 'pas de créneau hors des horaires (pause 14h-18h)');
  assert.ok(labels.includes('13:45') && labels.includes('18:00'), 'les créneaux reprennent à l’ouverture du soir');
  ok('aucun créneau hors des horaires d’ouverture');

  const closed = computeSlots({ ...base, closures: [{ from: '2026-12-07', to: '2026-12-07', reason: null }] });
  assert.equal(closed.length, 0);
  ok('une fermeture exceptionnelle supprime tous les créneaux du jour');

  const used = computeSlots({ ...base, usage: { [slots[0]!.start]: 2, [slots[1]!.start]: 1 } });
  assert.equal(used[0]!.full, true);
  assert.equal(used[1]!.full, false);
  assert.equal(computeSlots({ ...base, capacity: 0, usage: { [slots[0]!.start]: 99 } })[0]!.full, false);
  ok('un créneau plein est marqué complet ; capacité 0 = illimité');

  assert.ok(findSlot(slots, slots[3]!.start));
  assert.equal(findSlot(slots, '2026-12-07T10:31:00Z'), undefined);
  assert.equal(findSlot(slots, 'pas une date'), undefined);
  ok('un créneau inventé ou hors grille est refusé');

  // service qui passe minuit : un bar ouvert de 18h à 02h propose des créneaux après minuit, jamais le lendemain en journée
  const night = computeSlots({ ...base, hours: { mon: [['18:00', '02:00']] as [string, string][], tue: [] }, now: new Date('2026-12-07T21:30:00Z'), minLeadMinutes: 10 });
  const nightLabels = night.map((s) => label(s.start));
  assert.ok(nightLabels.includes('00:30'), 'créneaux après minuit dans la continuité du service');
  assert.ok(night.every((s) => localParts(new Date(s.start), TZ).minutes < 6 * 60 || localParts(new Date(s.start), TZ).ymd === '2026-12-07'), 'pas de jour suivant en journée');
  ok('un service qui passe minuit propose les créneaux d’après minuit, pas ceux du lendemain');

  // estimation selon la charge
  const e0 = estimateKitchen({ now, prepMinutes: 10, extraMinutesPerOrder: 2, rushExtraMinutes: 0, queueCount: 0, observedMinutes: null });
  const e5 = estimateKitchen({ now, prepMinutes: 10, extraMinutesPerOrder: 2, rushExtraMinutes: 0, queueCount: 5, observedMinutes: null });
  assert.ok(e5.minutes > e0.minutes && e5.showRange && !e0.showRange);
  assert.ok(e5.to.getTime() > e5.from.getTime() && e5.from.getTime() <= e5.readyAt.getTime() && e5.readyAt.getTime() <= e5.to.getTime());
  assert.equal(e5.readyAt.getTime() % (5 * 60_000), 0);
  ok('l’estimation grandit avec la file ; la fourchette contient l’heure annoncée et ne s’affiche que si la cuisine est chargée');
  const slow = estimateKitchen({ now, prepMinutes: 10, extraMinutesPerOrder: 0, rushExtraMinutes: 0, queueCount: 0, observedMinutes: 30 });
  const fast = estimateKitchen({ now, prepMinutes: 10, extraMinutesPerOrder: 0, rushExtraMinutes: 0, queueCount: 0, observedMinutes: 1 });
  assert.ok(slow.minutes > e0.minutes, 'cuisine plus lente que prévu : on annonce plus long');
  assert.ok(fast.minutes >= 7, 'jamais trop optimiste : au plus 25 % sous le délai réglé');
  ok('le temps réellement observé corrige l’estimation, sans jamais être trop optimiste');

  // règles d'annulation et d'attente
  const nowMs = now.getTime();
  assert.equal(isUpcoming(new Date(nowMs + 60 * 60_000).toISOString(), nowMs, 15), true);
  assert.equal(isUpcoming(new Date(nowMs + 10 * 60_000).toISOString(), nowMs, 15), false);
  assert.equal(isUpcoming(null, nowMs, 15), false);
  ok('une commande reste « à venir » jusqu’à X minutes avant son heure');
  const paid = (minAgo: number) => new Date(nowMs - minAgo * 60_000).toISOString();
  assert.equal(onlineCancelOpen({ paidAt: paid(1), scheduledFor: null, nowMs, windowMinutes: 3, releaseMinutes: 15 }), true);
  assert.equal(onlineCancelOpen({ paidAt: paid(10), scheduledFor: null, nowMs, windowMinutes: 3, releaseMinutes: 15 }), false);
  assert.equal(onlineCancelOpen({ paidAt: paid(1), scheduledFor: null, nowMs, windowMinutes: 0, releaseMinutes: 15 }), false);
  assert.equal(onlineCancelOpen({ paidAt: paid(10), scheduledFor: new Date(nowMs + 3 * 3600_000).toISOString(), nowMs, windowMinutes: 3, releaseMinutes: 15 }), true);
  ok('annulation en ligne : fenêtre courte après paiement, ou tant que la commande est « à venir »');
  const row = { payment_method: 'online', paid_at: paid(1), scheduled_for: null, windowMinutes: 3, releaseMinutes: 15 };
  assert.equal(canCustomerCancel({ ...row, status: 'ready', payment_status: 'paid' }, nowMs), false);
  assert.equal(canCustomerCancel({ ...row, status: 'completed', payment_status: 'paid' }, nowMs), false);
  assert.equal(canCustomerCancel({ ...row, status: 'preparing', payment_status: 'paid', payment_method: 'counter' }, nowMs), false);
  assert.equal(canCustomerCancel({ ...row, status: 'awaiting_payment', payment_status: 'unpaid', payment_method: 'counter' }, nowMs), true);
  ok('jamais d’annulation une fois prête, remise, ou encaissée au comptoir');

  assert.equal(cleanTableLabel('12'), '12');
  assert.equal(cleanTableLabel(' A 3 '), 'A 3');
  assert.equal(cleanTableLabel('<script>'), null);
  assert.equal(cleanTableLabel('x'.repeat(11)), null);
  assert.equal(cleanTableLabel(''), null);
  ok('le numéro de table est nettoyé (pas de balises, 10 caractères au plus)');

  // ---- commander quand c'est fermé : créneaux du prochain jour d'ouverture
  const week = { mon: [['11:00', '14:00']] as [string, string][], tue: [['11:00', '14:00']] as [string, string][], wed: [['11:00', '14:00']] as [string, string][] };
  const midnight = { now: new Date('2026-12-06T23:00:00Z'), timeZone: TZ, hours: week, closures: [], slotMinutes: 15, minLeadMinutes: 20, capacity: 2, usage: {} };
  const clockOf = (iso: string) => formatWhen(new Date(iso), TZ, 'fr', midnight.now);
  const next = computePreorderSlots(midnight); // lundi 00h00
  assert.equal(clockOf(next[0]!.start), '11h30');
  assert.equal(clockOf(next.at(-1)!.start), '13h45');
  ok('à minuit : créneaux du jour même, premier après l’ouverture plus le délai, rien à la fermeture');

  const evening = computePreorderSlots({ ...midnight, now: new Date('2026-12-07T21:00:00Z') });
  assert.equal(formatWhen(new Date(evening[0]!.start), TZ, 'fr', new Date('2026-12-07T21:00:00Z')), 'demain à 11h30');
  assert.ok(evening.every((s) => localParts(new Date(s.start), TZ).ymd === '2026-12-08'));
  ok('le soir : uniquement le lendemain, annoncé « demain »');

  const holidays = computePreorderSlots({ ...midnight, closures: [{ from: '2026-12-07', to: '2026-12-08', reason: null }] });
  assert.equal(localParts(new Date(holidays[0]!.start), TZ).ymd, '2026-12-09');
  assert.equal(computePreorderSlots({ ...midnight, hours: { mon: [] } }).length, 0);
  ok('congés sautés ; aucun jour d’ouverture : aucun créneau');

  const late = computePreorderSlots({ ...midnight, hours: { mon: [['18:00', '02:00']], tue: [['18:00', '02:00']] }, now: new Date('2026-12-07T09:00:00Z') });
  assert.equal(formatWhen(new Date(late[0]!.start), TZ, 'fr', new Date('2026-12-07T09:00:00Z')), '18h30');
  assert.equal(localParts(new Date(late.at(-1)!.start), TZ).ymd, '2026-12-08');
  assert.equal(localParts(new Date(late.at(-1)!.start), TZ).minutes, 105);
  ok('un service qui passe minuit reste entier, sans proposer le soir suivant');

  const base2 = { preorderEnabled: true, preorderCounterAllowed: false, payOnlineEnabled: true, payCounterEnabled: true };
  assert.deepEqual(preorderPayments(base2), { online: true, counter: false });
  assert.equal(preorderPayments({ ...base2, payOnlineEnabled: false }), null);
  assert.deepEqual(preorderPayments({ ...base2, preorderCounterAllowed: true }), { online: true, counter: true });
  assert.equal(preorderPayments({ ...base2, preorderEnabled: false }), null);
  ok('par défaut : paiement en ligne obligatoire ; sans lui, pas de commande à l’avance');
}

/* ------------------------------------------------------------------ commander quand c'est fermé (base) */

async function preorders() {
  console.log('Commander quand c’est fermé (base locale)');
  await withTenant(async ({ id, slug, reload, line }) => {
    // fermé maintenant à coup sûr : ouvert chaque jour sur une heure située dans six heures
    const hour = (localParts(new Date(), TZ).minutes / 60 + 6) | 0;
    const range = [`${String(hour % 24).padStart(2, '0')}:00`, `${String((hour + 1) % 24).padStart(2, '0')}:00`];
    const hours = Object.fromEntries(Object.keys(ALL_DAYS).map((d) => [d, [range]]));
    await admin.from('tenants').update({ opening_hours: hours, table_mode: 'off', schedule_enabled: false }).eq('id', id);
    let tenant = await reload();

    const info = await getServiceInfo(tenant);
    assert.equal(info.state, 'closed');
    assert.ok(info.preorder);
    const slots = await getPreorderSlots(tenant);
    assert.equal(slots[0]!.start, info.preorder!.firstSlot);
    ok('restaurant fermé : le site annonce le premier retrait possible (même sans « commander pour plus tard »)');

    const at = slots[0]!.start;
    const none = await place(slug, line, { paymentMethod: 'online' });
    assert.ok(!none.ok && none.error === 'closed');
    const counter = await place(slug, line, { paymentMethod: 'counter', scheduledFor: at });
    assert.ok(!counter.ok && counter.error === 'payment');
    const wrong = await place(slug, line, { paymentMethod: 'online', scheduledFor: new Date(Date.parse(at) - 3 * 3600_000).toISOString() });
    assert.ok(!wrong.ok && wrong.error === 'slot');
    ok('fermé : sans heure, au comptoir ou hors horaires, le serveur refuse');

    const paid = await place(slug, line, { paymentMethod: 'online', scheduledFor: at });
    assert.ok(paid.ok);
    const token = (paid as { token: string }).token;
    const { data: row } = await admin.from('orders').select('is_preorder, scheduled_for, business_date').eq('public_token', token).single();
    assert.equal(row!.is_preorder, true);
    assert.equal(Date.parse(row!.scheduled_for!), Date.parse(at));
    assert.equal(row!.business_date, businessDate(new Date(at), TZ));
    ok('commande à l’avance enregistrée pour le jour du retrait');

    assert.equal(await switchToCounter(token), 'unavailable');
    assert.equal(await payDemo(token, '4242 4242 4242 4242'), 'paid');
    ok('elle ne peut pas basculer au comptoir ; payée en ligne, elle est prise en compte');

    await admin.from('tenants').update({ preorder_counter_allowed: true }).eq('id', id);
    const allowed = await place(slug, line, { paymentMethod: 'counter', scheduledFor: at });
    assert.ok(allowed.ok);
    ok('le restaurant peut autoriser le comptoir pour les commandes à l’avance');

    await admin.from('tenants').update({ ordering_enabled: false }).eq('id', id);
    const paused = await place(slug, line, { paymentMethod: 'online', scheduledFor: at });
    assert.ok(!paused.ok && paused.error === 'paused');
    await admin.from('tenants').update({ ordering_enabled: true, preorder_enabled: false }).eq('id', id);
    const off = await place(slug, line, { paymentMethod: 'online', scheduledFor: at });
    assert.ok(!off.ok && off.error === 'closed');
    tenant = await reload();
    assert.equal((await getServiceInfo(tenant)).preorder, null);
    ok('commandes en pause ou option désactivée : rien ne passe quand c’est fermé');
  });
}

/* ------------------------------------------------------------------ base de données */

async function withTenant<T>(run: (ctx: { id: string; slug: string; reload: () => Promise<ReturnType<typeof toPublicTenant>>; line: LineConfig; lineNoChoice: () => LineConfig }) => Promise<T>) {
  const slug = 'check-commande';
  await admin.from('tenants').delete().eq('slug', slug);
  const { data: t, error } = await admin
    .from('tenants')
    .insert({
      slug,
      name: 'Test commande',
      status: 'live',
      is_demo: true,
      timezone: TZ,
      opening_hours: ALL_DAYS,
      pay_counter_enabled: true,
      pay_online_enabled: true,
      accept_takeaway: true,
      accept_dine_in: true,
      schedule_enabled: true,
      schedule_slot_minutes: 15,
      schedule_min_lead_minutes: 5,
      schedule_capacity: 2,
      schedule_release_minutes: 15,
      table_mode: 'required',
      customer_cancel_window_minutes: 3,
    })
    .select('*')
    .single();
  if (error || !t) throw new Error(`création du restaurant de test : ${error?.message}`);
  try {
    await applySnackTemplate(admin, t.id);
    const catalog = await fetchCatalog(admin, t.id);
    const water = catalog.products.find((p) => p.name.fr === 'Eau 50cl')!;
    const line: LineConfig = { productId: water.id, isMenu: false, quantity: 1, selections: defaultSelections(catalog, water, false), removed: [], note: '' };
    const reload = async () => toPublicTenant((await admin.from('tenants').select('*').eq('id', t.id).single()).data!);
    return await run({ id: t.id, slug, reload, line, lineNoChoice: () => ({ ...line }) });
  } finally {
    await admin.from('tenants').delete().eq('id', t.id);
  }
}

let seq = 0;
const place = (slug: string, line: LineConfig, over: Record<string, unknown> = {}, ip?: string) =>
  createOrder(
    { slug, locale: 'fr', clientRef: crypto.randomUUID(), customerName: 'Test', diningMode: 'takeaway', paymentMethod: 'counter', lines: [line], ...over },
    { ip: ip ?? `198.51.100.${(seq++ % 250) + 1}`, userAgent: `check-commande-${seq}` },
  );

async function database() {
  console.log('Créneaux, table, annulation, charge (base locale)');
  const local = localParts(new Date(), TZ);
  if (local.minutes > 23 * 60 + 5 || local.minutes < 2) {
    console.log('  (test sauté : trop près de minuit pour des créneaux « aujourd’hui » stables)');
    return;
  }

  await withTenant(async ({ id, slug, reload, line }) => {
    let tenant = await reload();
    const slots = await getSlots(tenant);
    assert.ok(slots.length >= 1, 'le restaurant ouvert toute la journée propose des créneaux');
    const free = slots.find((s) => !s.full)!;

    // ---- capacité : 6 clients valident le MÊME créneau à la même seconde, 2 places
    const results = await Promise.all(Array.from({ length: 6 }, () => place(slug, line, { diningMode: 'takeaway', scheduledFor: free.start })));
    const okCount = results.filter((r) => r.ok).length;
    const fullCount = results.filter((r) => !r.ok && r.error === 'slot_full').length;
    assert.equal(okCount, 2, `exactement 2 commandes acceptées (capacité) : ${okCount}`);
    assert.equal(fullCount, 4);
    const { count } = await admin.from('orders').select('id', { count: 'exact', head: true }).eq('tenant_id', id).eq('scheduled_for', free.start);
    assert.equal(count, 2);
    ok('capacité par créneau : jamais dépassée, même avec 6 commandes simultanées');

    const after = await getSlots(tenant);
    assert.equal(after.find((s) => s.start === free.start)!.full, true);
    ok('le créneau plein est grisé pour les clients suivants');

    // ---- le même envoi répété ne consomme pas une place de plus
    const other = slots.find((s) => !s.full && s.start !== free.start)!;
    const clientRef = crypto.randomUUID();
    const first = await place(slug, line, { clientRef, scheduledFor: other.start });
    const again = await place(slug, line, { clientRef, scheduledFor: other.start });
    assert.ok(first.ok && again.ok && first.token === again.token);
    const { count: used } = await admin.from('orders').select('id', { count: 'exact', head: true }).eq('tenant_id', id).eq('scheduled_for', other.start);
    assert.equal(used, 1);
    ok('un double envoi retrouve la même commande sans prendre une deuxième place');

    // ---- créneaux invalides
    const past = await place(slug, line, { scheduledFor: new Date(Date.now() - 3600_000).toISOString() });
    const offGrid = await place(slug, line, { scheduledFor: new Date(Date.parse(free.start) + 60_000).toISOString() });
    const tomorrow = await place(slug, line, { scheduledFor: new Date(Date.now() + 26 * 3600_000).toISOString() });
    for (const r of [past, offGrid, tomorrow]) assert.ok(!r.ok && r.error === 'slot');
    ok('créneau passé, hors grille ou d’un autre jour : refusé par le serveur');

    // ---- horaires : un créneau qui sort des horaires n'existe pas côté serveur
    const closes = new Date(Date.now() - 2 * 3600_000);
    const day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][closes.getUTCDay()]!;
    void day;
    await admin.from('tenants').update({ opening_hours: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [['03:00', '03:30']] } }).eq('id', id);
    tenant = await reload();
    // un snack qui n'ouvre plus aujourd'hui (ou plus à cette heure) ne propose rien et refuse la commande
    const noHours = await place(slug, line, { scheduledFor: free.start });
    assert.ok(!noHours.ok);
    await admin.from('tenants').update({ opening_hours: ALL_DAYS }).eq('id', id);
    ok('hors horaires d’ouverture : aucune commande acceptée');

    // ---- fonction désactivée
    await admin.from('tenants').update({ schedule_enabled: false }).eq('id', id);
    const disabled = await place(slug, line, { scheduledFor: other.start });
    assert.ok(!disabled.ok && disabled.error === 'slot');
    await admin.from('tenants').update({ schedule_enabled: true }).eq('id', id);
    ok('commander pour plus tard désactivé : refusé côté serveur');

    // ---- numéro de table
    const noTable = await place(slug, line, { diningMode: 'dine_in' });
    assert.ok(!noTable.ok && noTable.error === 'table');
    const evil = await place(slug, line, { diningMode: 'dine_in', tableLabel: '<img src=x>' });
    assert.ok(!evil.ok && evil.error === 'table');
    const withTable = await place(slug, line, { diningMode: 'dine_in', tableLabel: '12' });
    assert.ok(withTable.ok);
    const { data: stored } = await admin.from('orders').select('table_label, dining_mode').eq('public_token', (withTable as { token: string }).token).single();
    assert.equal(stored!.table_label, '12');
    const takeaway = await place(slug, line, { diningMode: 'takeaway', tableLabel: '5' });
    assert.ok(takeaway.ok);
    const { data: ta } = await admin.from('orders').select('table_label').eq('public_token', (takeaway as { token: string }).token).single();
    assert.equal(ta!.table_label, null);
    ok('table obligatoire pour « sur place » ; valeur nettoyée ; ignorée à emporter');
    await admin.from('tenants').update({ table_mode: 'optional' }).eq('id', id);
    assert.ok((await place(slug, line, { diningMode: 'dine_in' })).ok);
    await admin.from('tenants').update({ table_mode: 'off' }).eq('id', id);
    const offRes = await place(slug, line, { diningMode: 'dine_in', tableLabel: '9' });
    assert.ok(offRes.ok);
    const { data: offRow } = await admin.from('orders').select('table_label').eq('public_token', (offRes as { token: string }).token).single();
    assert.equal(offRow!.table_label, null);
    ok('table facultative acceptée sans numéro ; désactivée : jamais enregistrée');
    await admin.from('tenants').update({ table_mode: 'required' }).eq('id', id);

    // ---- annulation par le client : commande au comptoir non réglée
    const counter = await place(slug, line, { paymentMethod: 'counter' });
    assert.ok(counter.ok);
    const c1 = await cancelOrderByCustomer((counter as { token: string }).token);
    assert.deepEqual(c1, { ok: true, refunded: false });
    const { data: cRow } = await admin.from('orders').select('status, cancelled_by').eq('public_token', (counter as { token: string }).token).single();
    assert.equal(cRow!.status, 'cancelled');
    assert.equal(cRow!.cancelled_by, 'customer');
    const c2 = await cancelOrderByCustomer((counter as { token: string }).token);
    assert.ok(!c2.ok && c2.error === 'too_late');
    assert.deepEqual(await cancelOrderByCustomer('00000000-0000-4000-8000-000000000000'), { ok: false, error: 'not_found' });
    assert.deepEqual(await cancelOrderByCustomer('pas un jeton'), { ok: false, error: 'not_found' });
    ok('le client annule sa commande non réglée ; une 2e annulation ou un faux jeton est refusé');

    // ---- annulation d'une commande payée EN LIGNE : dans la fenêtre, remboursée
    const online = await place(slug, line, { paymentMethod: 'online' });
    assert.ok(online.ok);
    const token = (online as { token: string }).token;
    assert.equal(await payDemo(token, '4242 4242 4242 4242'), 'paid');
    const refunded = await cancelOrderByCustomer(token);
    assert.deepEqual(refunded, { ok: true, refunded: true });
    const { data: oRow } = await admin.from('orders').select('status, payment_status').eq('public_token', token).single();
    assert.deepEqual(oRow, { status: 'cancelled', payment_status: 'refunded' });
    ok('commande payée en ligne annulée dans la fenêtre : remboursée automatiquement');

    // ---- hors fenêtre : refusé ; prête : refusé
    const late = await place(slug, line, { paymentMethod: 'online' });
    const lateToken = (late as { token: string }).token;
    await payDemo(lateToken, '4242 4242 4242 4242');
    await admin.from('orders').update({ paid_at: new Date(Date.now() - 10 * 60_000).toISOString() }).eq('public_token', lateToken);
    const tooLate = await cancelOrderByCustomer(lateToken);
    assert.ok(!tooLate.ok && tooLate.error === 'too_late');
    await admin.from('orders').update({ paid_at: new Date().toISOString(), status: 'ready', ready_at: new Date().toISOString() }).eq('public_token', lateToken);
    const ready = await cancelOrderByCustomer(lateToken);
    assert.ok(!ready.ok && ready.error === 'too_late');
    const { data: lRow } = await admin.from('orders').select('status, payment_status').eq('public_token', lateToken).single();
    assert.deepEqual(lRow, { status: 'ready', payment_status: 'paid' });
    ok('hors fenêtre ou commande prête : l’annulation est refusée et la commande ne bouge pas');

    // ---- commande « à venir » payée : annulable jusqu'à son passage en préparation
    const upcoming = await place(slug, line, { paymentMethod: 'online', scheduledFor: slots[slots.length - 1]!.start });
    if (upcoming.ok && Date.parse(slots[slots.length - 1]!.start) - Date.now() > 20 * 60_000) {
      await payDemo(upcoming.token, '4242 4242 4242 4242');
      await admin.from('orders').update({ paid_at: new Date(Date.now() - 30 * 60_000).toISOString() }).eq('public_token', upcoming.token);
      assert.deepEqual(await cancelOrderByCustomer(upcoming.token), { ok: true, refunded: true });
      ok('une commande payée pour plus tard reste annulable (remboursée) tant qu’elle est « à venir »');
    }

    // ---- échec du remboursement : la commande revient exactement comme avant
    const failing = await place(slug, line, { paymentMethod: 'online' });
    const failToken = (failing as { token: string }).token;
    await payDemo(failToken, '4242 4242 4242 4242');
    await admin.from('orders').update({ payment_provider: 'stripe', payment_intent_id: 'pi_inexistant' }).eq('public_token', failToken);
    const failed = await cancelOrderByCustomer(failToken);
    assert.ok(!failed.ok && failed.error === 'refund_failed');
    const { data: fRow } = await admin.from('orders').select('status, payment_status, cancelled_by').eq('public_token', failToken).single();
    assert.deepEqual(fRow, { status: 'preparing', payment_status: 'paid', cancelled_by: null });
    ok('remboursement impossible : la commande n’est PAS annulée et revient en préparation');

    // ---- une commande au comptoir pour plus tard n'expire pas avant son heure
    const sched = await place(slug, line, { paymentMethod: 'counter', scheduledFor: slots[slots.length - 1]!.start });
    const immediate = await place(slug, line, { paymentMethod: 'counter' });
    assert.ok(sched.ok && immediate.ok);
    const old = new Date(Date.now() - 3 * 3600_000).toISOString();
    await admin.from('orders').update({ created_at: old }).in('public_token', [(sched as { token: string }).token, (immediate as { token: string }).token]);
    await expireStaleOrders(id, 30);
    const states = await admin.from('orders').select('public_token, status').in('public_token', [(sched as { token: string }).token, (immediate as { token: string }).token]);
    const by = new Map((states.data ?? []).map((r) => [r.public_token, r.status]));
    assert.equal(by.get((immediate as { token: string }).token), 'expired');
    if (Date.parse(slots[slots.length - 1]!.start) > Date.now() - 30 * 60_000) assert.equal(by.get((sched as { token: string }).token), 'awaiting_payment');
    ok('une commande pour plus tard n’expire pas avant son heure ; une commande oubliée expire');

    // ---- charge de la cuisine et estimation côté serveur
    await admin.from('orders').delete().eq('tenant_id', id);
    tenant = await reload();
    const idle = await getServiceInfo(tenant);
    assert.equal(idle.queue, 0);
    assert.equal(idle.showRange, false);
    for (let i = 0; i < 4; i++) {
      const o = await place(slug, line, { paymentMethod: 'online' });
      assert.ok(o.ok);
      assert.equal(await payDemo((o as { token: string }).token, '4242 4242 4242 4242'), 'paid');
    }
    const busy = await getServiceInfo(tenant);
    assert.equal(busy.queue, 4);
    assert.equal(busy.showRange, true);
    assert.ok(Date.parse(busy.readyTo) > Date.parse(busy.readyFrom));
    assert.ok(busy.minutes >= idle.minutes);
    ok('l’estimation affichée tient compte des commandes en préparation et annonce une fourchette');

    const { data: preparing } = await admin.from('orders').select('id').eq('tenant_id', id).eq('status', 'preparing');
    for (const o of preparing ?? []) {
      await admin.from('orders').update({ paid_at: new Date(Date.now() - 25 * 60_000).toISOString(), ready_at: new Date(Date.now() - 5 * 60_000).toISOString(), status: 'completed' }).eq('id', o.id);
    }
    const load = await getKitchenLoad(id, 15);
    assert.equal(load.queueCount, 0);
    assert.equal(load.observedMinutes, 20);
    ok('le temps de préparation réellement observé est mesuré sur les dernières commandes');

    // ---- fausses commandes : le gérant bloque l'appareil, et lui seul (pas les voisins sur le même Wi-Fi)
    const client = { ip: '203.0.113.99', userAgent: 'appareil-abusif' };
    const send = (c: typeof client) => createOrder({ slug, locale: 'fr', clientRef: crypto.randomUUID(), customerName: 'Faux', diningMode: 'takeaway', paymentMethod: 'counter', lines: [line] }, c);
    const fake = await send(client);
    assert.ok(fake.ok);
    const { data: fakeRow } = await admin.from('orders').select('id').eq('public_token', (fake as { token: string }).token).single();
    assert.equal(await setOrderDeviceBlocked(admin, { tenantId: crypto.randomUUID(), orderId: fakeRow!.id, blocked: true, by: 'autre' }), false);
    assert.ok((await send(client)).ok, 'un autre restaurant ne peut pas bloquer depuis une commande qui n’est pas la sienne');
    assert.equal(await setOrderDeviceBlocked(admin, { tenantId: id, orderId: fakeRow!.id, blocked: true, by: 'gerant' }), true);
    assert.equal((await deviceStates(admin, id, [fakeRow!.id])).get(fakeRow!.id), 'blocked');
    const refused = await send(client);
    assert.ok(!refused.ok && refused.error === 'rate_limited');
    assert.ok((await send({ ip: client.ip, userAgent: 'autre-telephone' })).ok, 'un autre téléphone du même réseau commande toujours');
    assert.equal(await setOrderDeviceBlocked(admin, { tenantId: id, orderId: fakeRow!.id, blocked: false, by: 'gerant' }), true);
    assert.ok((await send(client)).ok);
    ok('appareil d’une fausse commande : bloqué puis débloqué par le restaurant, sans toucher aux autres téléphones');
  });

  // ---- historique « Recommander » revalidé avec la carte d'aujourd'hui
  await withTenant(async ({ id, line }) => {
    const catalog = await fetchCatalog(admin, id);
    const tacos = catalog.products.find((p) => p.name.fr === 'Tacos 2 viandes')!;
    const broken: LineConfig = { productId: tacos.id, isMenu: false, quantity: 2, selections: {}, removed: [], note: '' }; // viandes et sauces manquantes
    const gone: LineConfig = { ...line, productId: '00000000-0000-4000-8000-000000000001' };
    const res = classifyReorder(catalog, [line, broken, gone]);
    assert.equal(res.addable.length, 2);
    assert.equal(res.fix, 1);
    assert.equal(res.missing, 1);
    ok('« Recommander » : produit disparu signalé, règle changée marquée « à corriger », jamais perdu en silence');

    historyStore.update('t', () => []);
    for (let i = 0; i < 8; i++) rememberOrder('t', { token: `tok-${i}`, name: 'Karim', at: new Date().toISOString(), lines: [line] });
    rememberOrder('t', { token: 'tok-7', name: 'Karim', at: new Date().toISOString(), lines: [line] });
    const list = historyStore.get('t');
    assert.equal(list.length, MAX_HISTORY);
    assert.equal(list[0]!.token, 'tok-7');
    assert.equal(new Set(list.map((e) => e.token)).size, list.length);
    ok('l’historique garde les 5 dernières commandes de l’appareil, sans doublon, la plus récente d’abord');
  });
}

async function main() {
  pure();
  await database();
  await preorders();
  console.log(`\n${passed} vérifications réussies.`);
}

main().catch(async (e) => {
  console.error('\nÉCHEC :', e instanceof Error ? e.message : e);
  await admin.from('tenants').delete().eq('slug', 'check-commande');
  process.exit(1);
});
