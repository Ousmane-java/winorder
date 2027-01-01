/**
 * Vérifications automatiques (base LOCALE) : règles de prix et isolation entre snacks.
 * Lancer : npm run check
 */
import './local-only';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';
import { fetchCatalog } from '../src/lib/data/catalog';
import { activeLinks, defaultSelections, priceLine, selectedCount } from '../src/lib/catalog/pricing';
import type { Catalog, CatalogProduct, LineConfig } from '../src/lib/catalog/types';
import { createOrder } from '../src/lib/orders/create';
import { isSafeHttpsUrl, parseDeliveryLinks } from '../src/lib/data/delivery';
import { toPublicTenant } from '../src/lib/data/tenant';
import { parseContent } from '../src/lib/data/content';
import { activeClosure, formatYmd, parseClosures, todayIn } from '../src/lib/service';
import { computeDiscount, isValidCode, judgePromo, normalizeCode } from '../src/lib/promo';
import { passwordSchema } from '../src/lib/password';
import { loadBoardState } from '../src/lib/data/board';
import { upsellCandidates } from '../src/lib/catalog/upsell';
import { createPersistedStore } from '../src/lib/persisted-store';
import { expireStaleOnlineOrders, payDemo, settle, switchToCounter } from '../src/lib/payments/orders';

// Ces vérifications utilisent la fausse carte : jamais Stripe, même si des clés sont dans .env.local.
process.env.STRIPE_SECRET_KEY = '';
process.env.PAYMENTS_MODE = 'demo';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

const admin = createClient<Database>(url, serviceKey, opts);
let passed = 0;
const ok = (name: string) => {
  console.log(`  ✓ ${name}`);
  passed++;
};

/** Sélection valide minimale : pour chaque choix obligatoire (viandes, sauces…), les premières options disponibles. */
function validSelections(catalog: Catalog, product: CatalogProduct, isMenu: boolean): LineConfig['selections'] {
  const sel = defaultSelections(catalog, product, isMenu);
  for (const link of activeLinks(product, isMenu)) {
    const group = catalog.groups[link.groupId]!;
    const picked = [...(sel[link.groupId] ?? [])];
    for (const o of group.options.filter((x) => x.isAvailable)) {
      if (selectedCount(picked) >= link.rules.min) break;
      if (!picked.some((p) => p.optionId === o.id)) picked.push({ optionId: o.id, qty: 1 });
    }
    if (picked.length > 0) sel[link.groupId] = picked;
  }
  return sel;
}

async function pricing() {
  console.log('Règles de prix et de choix');
  const { data: tenant } = await admin.from('tenants').select('id').eq('slug', 'demo').single();
  const catalog = await fetchCatalog(admin, tenant!.id);
  const byName = (fr: string) => catalog.products.find((p) => p.name.fr === fr)!;
  const optionId = (groupName: string, optName: string) => {
    const g = Object.values(catalog.groups).find((x) => x.name.fr === groupName)!;
    return g.options.find((o) => o.name.fr === optName)!.id;
  };
  const groupId = (name: string) => Object.values(catalog.groups).find((g) => g.name.fr === name)!.id;

  const tacos = byName('Tacos 2 viandes');
  const base = (): LineConfig => ({ productId: tacos.id, isMenu: false, quantity: 1, selections: defaultSelections(catalog, tacos, false), removed: [], note: '' });

  // 2 viandes exactement
  let cfg = base();
  assert.ok(priceLine(catalog, cfg).errors.some((e) => e.code === 'min'));
  ok('un tacos 2 viandes sans viande est refusé');

  cfg.selections[groupId('Viandes')] = [{ optionId: optionId('Viandes', 'Kebab'), qty: 1 }, { optionId: optionId('Viandes', 'Steak'), qty: 1 }];
  const twoSauces = [{ optionId: optionId('Sauces', 'Blanche'), qty: 1 }, { optionId: optionId('Sauces', 'Harissa'), qty: 1 }];
  assert.ok(priceLine(catalog, cfg).errors.some((e) => e.code === 'min' && e.groupId === groupId('Sauces')));
  ok('un tacos sans sauce est refusé : les sauces sont obligatoires');
  cfg.selections[groupId('Sauces')] = [twoSauces[0]!];
  assert.ok(priceLine(catalog, cfg).errors.some((e) => e.code === 'min' && e.groupId === groupId('Sauces')));
  ok('un tacos avec 1 sauce au lieu de 2 est refusé : le nombre exact est imposé');
  cfg.selections[groupId('Sauces')] = twoSauces;
  const priced = priceLine(catalog, cfg);
  assert.equal(priced.errors.length, 0);
  assert.equal(priced.unitCents, 800);
  ok('2 viandes : accepté, prix 8,00 €');

  cfg.selections[groupId('Viandes')]!.push({ optionId: optionId('Viandes', 'Merguez'), qty: 1 });
  assert.ok(priceLine(catalog, cfg).errors.some((e) => e.code === 'max'));
  ok('3 viandes sur un tacos 2 viandes : refusé');

  // la même viande deux fois (tacos 2 viandes = 2 × kebab) : acceptée
  cfg = base();
  cfg.selections[groupId('Viandes')] = [{ optionId: optionId('Viandes', 'Kebab'), qty: 2 }];
  cfg.selections[groupId('Sauces')] = twoSauces;
  assert.equal(priceLine(catalog, cfg).errors.length, 0);
  ok('tacos 2 viandes : 2 fois la même viande acceptée');

  // supplément extras
  cfg = base();
  cfg.selections[groupId('Viandes')] = [{ optionId: optionId('Viandes', 'Kebab'), qty: 1 }, { optionId: optionId('Viandes', 'Steak'), qty: 1 }];
  cfg.selections[groupId('Sauces')] = twoSauces;
  cfg.selections[groupId('Extras')] = [{ optionId: optionId('Extras', 'Gruyère'), qty: 1 }];
  assert.equal(priceLine(catalog, cfg).unitCents, 850);
  ok('extra gruyère : +0,50 €');

  // menu : exige frites + boisson
  cfg = { ...base(), isMenu: true, selections: defaultSelections(catalog, tacos, true) };
  cfg.selections[groupId('Viandes')] = [{ optionId: optionId('Viandes', 'Kebab'), qty: 1 }, { optionId: optionId('Viandes', 'Steak'), qty: 1 }];
  cfg.selections[groupId('Sauces')] = twoSauces;
  assert.ok(priceLine(catalog, cfg).errors.some((e) => e.code === 'min' && e.groupId === groupId('Boisson')));
  ok('menu sans boisson : refusé');
  cfg.selections[groupId('Boisson')] = [{ optionId: optionId('Boisson', 'Eau 50cl'), qty: 1 }];
  cfg.selections[groupId('Frites')] = [{ optionId: optionId('Frites', 'Frites cheddar'), qty: 1 }];
  assert.ok(priceLine(catalog, cfg).errors.some((e) => e.code === 'min' && e.groupId === groupId('Sauce des frites')));
  ok('menu sans sauce pour les frites : refusé');
  cfg.selections[groupId('Sauce des frites')] = [{ optionId: optionId('Sauce des frites', 'Ketchup'), qty: 1 }];
  assert.equal(priceLine(catalog, cfg).errors.length, 0);
  assert.equal(priceLine(catalog, cfg).unitCents, 800 + 350 + 100);
  ok('menu complet : 8,00 + 3,50 (menu) + 1,00 (frites cheddar)');

  // option d'un autre groupe / identifiant truqué
  cfg = base();
  cfg.selections[groupId('Viandes')] = [{ optionId: '00000000-0000-4000-8000-000000000000', qty: 1 }, { optionId: optionId('Viandes', 'Kebab'), qty: 1 }];
  assert.ok(priceLine(catalog, cfg).errors.some((e) => e.code === 'unknown_option'));
  ok('option inventée : refusée');

  // sauces : n incluses, jusqu'à n + 2 (les suivantes au prix de la sauce), la même sauce peut être reprise
  const merguez = byName('Merguez');
  const sauceCfg = (product: typeof merguez, picks: [string, number][]): LineConfig => ({
    productId: product.id, isMenu: false, quantity: 1, selections: { ...defaultSelections(catalog, product, false), [groupId('Sauces')]: picks.map(([n, qty]) => ({ optionId: optionId('Sauces', n), qty })) }, removed: [], note: '',
  });
  assert.equal(priceLine(catalog, sauceCfg(merguez, [['Blanche', 1]])).unitCents, 600);
  assert.equal(priceLine(catalog, sauceCfg(merguez, [['Blanche', 1], ['Harissa', 1]])).unitCents, 650);
  assert.equal(priceLine(catalog, sauceCfg(merguez, [['Blanche', 1], ['Harissa', 1], ['Curry', 1]])).unitCents, 700);
  assert.ok(priceLine(catalog, sauceCfg(merguez, [['Blanche', 1], ['Harissa', 1], ['Curry', 1], ['Ketchup', 1]])).errors.some((e) => e.code === 'max'));
  ok('merguez : 1 sauce incluse, chaque sauce en plus +0,50 €, 4 sauces refusées (maximum 3)');
  assert.equal(priceLine(catalog, sauceCfg(merguez, [['Blanche', 2]])).errors.length, 0);
  assert.equal(priceLine(catalog, sauceCfg(merguez, [['Blanche', 2]])).unitCents, 650);
  ok('la même sauce deux fois : acceptée, la deuxième est facturée comme une sauce en plus');
  assert.equal(priceLine(catalog, sauceCfg(tacos, [['Blanche', 2]])).errors.some((e) => e.code === 'repeat'), false);
  ok('tacos : deux fois la même sauce = les 2 sauces incluses, sans supplément');

  // frites seules : la sauce est obligatoire aussi
  const fries = byName('Frites');
  const friesCfg: LineConfig = { productId: fries.id, isMenu: false, quantity: 1, selections: {}, removed: [], note: '' };
  assert.ok(priceLine(catalog, friesCfg).errors.some((e) => e.code === 'min' && e.groupId === groupId('Sauce des frites')));
  friesCfg.selections[groupId('Sauce des frites')] = [{ optionId: optionId('Sauce des frites', 'Blanche'), qty: 1 }];
  assert.equal(priceLine(catalog, friesCfg).errors.length, 0);
  assert.equal(priceLine(catalog, friesCfg).unitCents, 300);
  friesCfg.selections[groupId('Sauce des frites')] = [{ optionId: optionId('Sauce des frites', 'Blanche'), qty: 1 }, { optionId: optionId('Sauce des frites', 'Curry'), qty: 1 }];
  assert.equal(priceLine(catalog, friesCfg).unitCents, 350);
  ok('frites seules : une sauce obligatoire');

  // le nombre de sauces dépend du type de produit (réglé produit par produit)
  const burgerOf = (name: string, sauces: string[]): LineConfig => ({
    productId: byName(name).id, isMenu: false, quantity: 1, selections: { ...defaultSelections(catalog, byName(name), false), [groupId('Sauces')]: sauces.map((n) => ({ optionId: optionId('Sauces', n), qty: 1 })) }, removed: [], note: '',
  });
  assert.equal(priceLine(catalog, burgerOf('Hamburger', ['Blanche'])).errors.length, 0);
  assert.ok(priceLine(catalog, burgerOf('Hamburger', [])).errors.some((e) => e.code === 'min'));
  assert.equal(priceLine(catalog, burgerOf('Hamburger', ['Blanche', 'Harissa'])).errors.length, 0);
  assert.ok(priceLine(catalog, burgerOf('Hamburger', ['Blanche', 'Harissa', 'Curry', 'Ketchup'])).errors.some((e) => e.code === 'max'));
  assert.equal(priceLine(catalog, burgerOf('Triple Burger', ['Blanche', 'Harissa'])).errors.length, 0);
  assert.ok(priceLine(catalog, burgerOf('Triple Burger', ['Blanche'])).errors.some((e) => e.code === 'min'));
  ok('burger : 1 sauce obligatoire ; triple burger : 2 sauces obligatoires ; au-delà du maximum : refusé');

  // suggestions avant paiement : toujours ce qui manque, seul ou en menu
  const cats = (product: string, isMenu: boolean, inCart: string[] = []) =>
    upsellCandidates(catalog, byName(product), isMenu, inCart).map((g) => g.category.name.fr);
  assert.deepEqual(cats('Tacos 2 viandes', false), ['Desserts', 'Frites', 'Boissons', 'Suppléments']);
  ok('un tacos seul : desserts d’abord, puis frites, boissons et suppléments');
  assert.deepEqual(cats('Tacos 2 viandes', true), ['Desserts', 'Suppléments']);
  ok('un tacos en menu : on propose desserts et suppléments (frites et boisson sont déjà dans le menu)');
  assert.deepEqual(cats('Eau 50cl', false), ['Desserts', 'Frites']);
  ok('une boisson seule : frites et desserts, mais pas de suppléments');
  const dessertCat = catalog.categories.find((c) => c.name.fr === 'Desserts')!.id;
  assert.deepEqual(cats('Tacos 2 viandes', true, [dessertCat]), ['Suppléments']);
  ok('ce qui est déjà dans le panier n’est pas reproposé');
  for (const main of ['Tacos 2 viandes', 'Hamburger', 'Kebab', 'Galette Kebab', 'Salade Tenders']) {
    for (const menu of [false, true]) assert.ok(cats(main, menu).includes('Suppléments'), `${main} (${menu ? 'menu' : 'seul'}) : suppléments proposés`);
  }
  ok('suppléments proposés après n’importe quel plat (tacos, burger, sandwich, galette, salade), seul ou en menu');
  const friesSuggested = upsellCandidates(catalog, byName('Tacos 2 viandes'), false, []).find((g) => g.category.name.fr === 'Frites')!;
  assert.ok(friesSuggested.products.some((p) => p.name.fr === 'Frites'));
  ok('les frites (sauce obligatoire) restent proposées');

  // quantité
  cfg = base();
  cfg.quantity = 0;
  assert.ok(priceLine(catalog, cfg).errors.some((e) => e.code === 'quantity'));
  ok('quantité 0 : refusée');

  // images : chaque produit, option et catégorie a au moins une illustration (jamais de case vide)
  const items = [
    ...catalog.products.map((p) => ['produit', p.name.fr, p.visual.kind] as const),
    ...Object.values(catalog.groups).flatMap((g) => g.options.map((o) => ['option', `${g.name.fr} / ${o.name.fr}`, o.visual.kind] as const)),
    ...catalog.categories.map((c) => ['catégorie', c.name.fr, c.visual.kind] as const),
  ];
  const generic = items.filter(([, , kind]) => kind === 'plate');
  assert.equal(generic.length, 0, `illustration générique pour : ${generic.map(([t, n]) => `${t} ${n}`).join(', ')}`);
  ok(`${items.length} éléments de la carte ont tous une illustration dédiée`);
}

async function security() {
  console.log('Isolation et droits (RLS)');
  const anon = createClient<Database>(url, anonKey, opts);

  const orders = await anon.from('orders').select('id').limit(1);
  assert.equal(orders.data?.length ?? 0, 0);
  ok('un visiteur ne peut lire aucune commande');

  const products = await anon.from('products').select('id').limit(1);
  assert.ok((products.data?.length ?? 0) > 0);
  ok('un visiteur peut lire la carte d’un restaurant en ligne');

  const forced = await anon.from('products').update({ price_cents: 1 }).neq('id', '00000000-0000-0000-0000-000000000000').select('id');
  assert.equal(forced.data?.length ?? 0, 0);
  ok('un visiteur ne peut modifier aucun prix');

  const rpc = await anon.rpc('create_order', { p_tenant: '00000000-0000-0000-0000-000000000000', p_business_date: '2026-01-01', p_order: {}, p_items: [] });
  assert.ok(rpc.error);
  ok('un visiteur ne peut pas créer une commande directement (seulement via le serveur)');

  // second snack : le gérant du premier ne doit rien y voir
  await admin.from('tenants').delete().eq('slug', 'check-other');
  const { data: other } = await admin.from('tenants').insert({ slug: 'check-other', name: 'Autre', status: 'live' }).select('id').single();
  const { data: cat } = await admin.from('categories').insert({ tenant_id: other!.id, name: { fr: 'X' } }).select('id').single();
  void cat;
  const { data: o } = await admin
    .rpc('create_order', {
      p_tenant: other!.id,
      p_business_date: '2026-01-01',
      p_order: { customer_name: 'Secret', dining_mode: 'takeaway', payment_method: 'counter', subtotal_cents: 100, total_cents: 100 },
      p_items: [],
    });
  assert.ok(o?.length === 1);

  const manager = createClient<Database>(url, anonKey, opts);
  const login = await manager.auth.signInWithPassword({ email: 'gerant@demo.test', password: 'Demo1234!snack' });
  assert.ok(!login.error);
  const mine = await manager.from('orders').select('customer_name');
  assert.ok(!(mine.data ?? []).some((r) => r.customer_name === 'Secret'));
  ok('le gérant du restaurant A ne voit pas les commandes du restaurant B');
  // l'opérateur de la plateforme gère la plateforme : même avec sa propre session, la base ne lui donne aucune commande
  const operator = createClient<Database>(url, anonKey, opts);
  const opLogin = await operator.auth.signInWithPassword({ email: 'operateur@winorder.test', password: 'Demo1234!snack' });
  assert.ok(!opLogin.error);
  assert.ok(((await admin.from('orders').select('id', { count: 'exact', head: true })).count ?? 0) > 0);
  for (const table of ['orders', 'order_items', 'order_events', 'printers', 'print_jobs'] as const) {
    const read = await operator.from(table).select('*').limit(1);
    assert.equal(read.data?.length ?? 0, 0, `l'opérateur lit ${table}`);
  }
  ok('l’opérateur ne lit aucune commande de restaurant, même directement dans la base');
  const members = await manager.from('tenant_members').select('user_id');
  assert.ok((members.data ?? []).every((m) => m.user_id === login.data.user!.id));
  ok('le gérant ne voit que sa propre appartenance');
  const leadsRead = await anon.from('demo_requests').select('id').limit(1);
  assert.equal(leadsRead.data?.length ?? 0, 0);
  const leadsWrite = await anon.from('demo_requests').insert({ name: 'x', snack_name: 'x', phone: '0102030405', consent_at: new Date().toISOString() });
  assert.ok(leadsWrite.error);
  const leadsManager = await manager.from('demo_requests').select('id').limit(1);
  assert.equal(leadsManager.data?.length ?? 0, 0);
  ok('les demandes de démo sont illisibles et non inscriptibles depuis un navigateur (visiteur ou gérant)');
  // tables réservées à l'opérateur : jamais lisibles ni inscriptibles depuis un navigateur (visiteur ou gérant)
  for (const table of ['audit_log', 'platform_settings', 'support_tickets', 'support_messages', 'announcements', 'tenant_billing', 'billing_payments', 'blocked_clients'] as const) {
    for (const [who, client] of [['visiteur', anon], ['gérant', manager]] as const) {
      const read = await client.from(table).select('*').limit(1);
      assert.equal(read.data?.length ?? 0, 0, `${who} lit ${table}`);
    }
  }
  const forgedAudit = await manager.from('audit_log').insert({ action: 'faux.evenement' });
  assert.ok(forgedAudit.error, 'un gérant ne peut pas écrire dans le journal');
  const forgedPause = await manager.from('platform_settings').update({ ordering_paused: true }).eq('id', true).select('id');
  assert.equal(forgedPause.data?.length ?? 0, 0, 'un gérant ne peut pas couper la plateforme');
  const anonStats = await anon.rpc('platform_tenant_activity', { p_from: '2026-01-01', p_to: '2026-12-31' });
  assert.ok(anonStats.error, 'les statistiques de toutes les boutiques sont réservées au serveur');
  const anonAnon = await anon.rpc('anonymize_old_orders', { p_days: 30 });
  assert.ok(anonAnon.error, 'un visiteur ne peut pas anonymiser les commandes');
  ok('journal, support, annonces, facturation, appareils bloqués, interrupteur général et statistiques globales : inaccessibles depuis un navigateur');
  const hack = await manager.from('tenants').update({ name: 'Piraté' }).eq('slug', 'demo').select('id');
  assert.equal(hack.data?.length ?? 0, 0);
  ok('le gérant ne peut pas modifier le restaurant directement depuis le navigateur');

  await admin.from('tenants').delete().eq('slug', 'check-other');
}

async function passwords() {
  console.log('Mots de passe');
  for (const weak of ['court1A', 'toutenminuscules1', 'TOUTENMAJUSCULES1', 'SansChiffresDuTout']) assert.equal(passwordSchema.safeParse(weak).success, false, weak);
  assert.equal(passwordSchema.safeParse('Demo1234!snack').success, true);
  ok('la règle de mot de passe refuse les mots de passe faibles et accepte les bons');
  const r = await admin.rpc('anonymize_old_orders', { p_days: 5 });
  assert.ok(r.error, 'moins de 30 jours est refusé');
  ok('l’anonymisation RGPD refuse un délai inférieur à 30 jours');
}

async function delivery() {
  console.log('Livraison (liens vers les plateformes)');
  assert.ok(isSafeHttpsUrl('https://www.ubereats.com/fr/store/mon-snack'));
  for (const bad of ['javascript:alert(1)', 'http://www.ubereats.com', 'https://user:pass@evil.com', 'https://evil', '//evil.com', 'https://a.com/ b', 'data:text/html,x']) {
    assert.equal(isSafeHttpsUrl(bad), false, bad);
  }
  ok('seules les adresses https valides sont acceptées (javascript:, http:, identifiants intégrés refusés)');
  const parsed = parseDeliveryLinks([
    { platform: 'uber_eats', url: 'https://www.ubereats.com/fr' },
    { platform: 'hack', url: 'https://x.com' },
    { platform: 'other', url: 'javascript:alert(1)', label: 'x' },
    { platform: 'other', url: 'https://foodles.co', label: 'Foodles' },
    'n’importe quoi',
  ]);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1]?.label, 'Foodles');
  ok('les liens de livraison corrompus en base sont ignorés au lieu d’être affichés');
}

async function payments() {
  console.log('Paiement en ligne (mode démonstration)');
  const { data: tenant } = await admin.from('tenants').select('*').eq('slug', 'demo').single();
  const t = tenant!;
  const originalHours = t.opening_hours;
  const allDay = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['00:00', '23:59']]]));
  await admin.from('tenants').update({ opening_hours: allDay, ordering_enabled: true, pay_online_enabled: true, pay_counter_enabled: true }).eq('id', t.id);
  try {
    const catalog = await fetchCatalog(admin, t.id);
    const tacos = catalog.products.find((p) => p.name.fr === 'Tacos 2 viandes')!;
    const group = (name: string) => Object.values(catalog.groups).find((g) => g.name.fr === name)!;
    const opt = (g: string, o: string) => group(g).options.find((x) => x.name.fr === o)!.id;
    const line = (): LineConfig => {
      const cfg: LineConfig = { productId: tacos.id, isMenu: false, quantity: 1, selections: validSelections(catalog, tacos, false), removed: [], note: '' };
      cfg.selections[group('Viandes').id] = [{ optionId: opt('Viandes', 'Kebab'), qty: 1 }, { optionId: opt('Viandes', 'Steak'), qty: 1 }];
      return cfg;
    };
    const client = { ip: '203.0.113.7', userAgent: 'check' };
    const base = (over: Record<string, unknown> = {}) => ({
      slug: 'demo', locale: 'fr', clientRef: crypto.randomUUID(), customerName: 'Test', diningMode: 'takeaway', paymentMethod: 'online', lines: [line()], ...over,
    });
    const rowOf = async (token: string) => (await admin.from('orders').select('*').eq('public_token', token).single()).data!;
    const board = async () => (await loadBoardState(t)).orders;

    // 1. une commande en ligne non payée n'apparaît ni au comptoir ni en cuisine
    const ref = crypto.randomUUID();
    const r1 = await createOrder(base({ clientRef: ref }), client);
    assert.ok(r1.ok && r1.online);
    if (!r1.ok) return;
    let o1 = await rowOf(r1.token);
    assert.equal(o1.status, 'awaiting_payment');
    assert.equal(o1.payment_status, 'unpaid');
    assert.equal(o1.total_cents, 800);
    assert.ok(!(await board()).some((o) => o.id === o1.id));
    ok('commande en ligne non payée : créée, mais invisible au comptoir et en cuisine');

    // 2. même référence = même commande (double clic, coupure réseau)
    const again = await createOrder(base({ clientRef: ref }), client);
    assert.ok(again.ok && again.token === r1.token);
    const dup = await admin.from('orders').select('id', { count: 'exact', head: true }).eq('client_ref', ref);
    assert.equal(dup.count, 1);
    ok('un double envoi ne crée jamais deux commandes');

    // 3. carte refusée / invalide : rien n'est encaissé
    assert.equal(await payDemo(r1.token, '4000 0000 0000 0002'), 'declined');
    assert.equal(await payDemo(r1.token, '1234'), 'invalid');
    assert.equal((await rowOf(r1.token)).payment_status, 'unpaid');
    ok('carte refusée ou invalide : la commande reste non payée');

    // 4. paiement accepté : la commande part en cuisine, une seule fois
    assert.equal(await payDemo(r1.token, '4242 4242 4242 4242'), 'paid');
    o1 = await rowOf(r1.token);
    assert.equal(o1.status, 'preparing');
    assert.equal(o1.payment_status, 'paid');
    assert.equal(o1.paid_cents, 800);
    assert.ok((await board()).some((o) => o.id === o1.id && o.paymentMethod === 'online'));
    assert.equal(await payDemo(r1.token, '4242 4242 4242 4242'), 'closed');
    assert.equal(await settle({ ...o1 } as never, `demo_${o1.id}`, 800), 'noop');
    const events = await admin.from('order_events').select('type').eq('order_id', o1.id).eq('type', 'paid_online');
    assert.equal(events.data?.length, 1);
    ok('paiement accepté : en cuisine, encaissé une seule fois (rejouer ne change rien)');

    // 5. mauvais montant : jamais accepté
    const r2 = await createOrder(base(), client);
    assert.ok(r2.ok);
    if (!r2.ok) return;
    const o2 = await rowOf(r2.token);
    const wrong = await admin.rpc('mark_order_paid', { p_order: o2.id, p_intent: 'pi_test', p_paid_cents: 1 });
    assert.equal(wrong.data, false);
    assert.equal((await rowOf(r2.token)).payment_status, 'unpaid');
    ok('un montant payé différent du total est refusé');

    // 6. non payée à temps : elle expire ; un paiement tardif est remboursé et n'ouvre pas la commande
    await admin.from('orders').update({ created_at: new Date(Date.now() - 20 * 60_000).toISOString() }).eq('id', o2.id);
    await expireStaleOnlineOrders(t.id);
    assert.equal((await rowOf(r2.token)).status, 'expired');
    assert.equal(await settle({ ...o2 } as never, `demo_${o2.id}`, 800), 'refunded');
    const late = await rowOf(r2.token);
    assert.equal(late.status, 'expired');
    assert.equal(late.payment_status, 'refunded');
    assert.ok(!(await board()).some((o) => o.id === o2.id));
    ok('commande non réglée à temps : expirée ; paiement tardif remboursé automatiquement');

    // 7. « je préfère payer au comptoir »
    const r3 = await createOrder(base(), client);
    assert.ok(r3.ok);
    if (!r3.ok) return;
    assert.equal(await switchToCounter(r3.token), 'ok');
    const o3 = await rowOf(r3.token);
    assert.equal(o3.payment_method, 'counter');
    assert.equal(o3.status, 'awaiting_payment');
    assert.ok((await board()).some((o) => o.id === o3.id && o.status === 'awaiting_payment'));
    assert.equal(await payDemo(r3.token, '4242 4242 4242 4242'), 'closed');
    ok('passer au comptoir : la commande apparaît « à encaisser » et le paiement en ligne se ferme');

    // 8. paiement au comptoir inchangé
    const r4 = await createOrder(base({ paymentMethod: 'counter' }), client);
    assert.ok(r4.ok && !r4.online);
    ok('le paiement au comptoir fonctionne toujours');

    // 9. en ligne désactivé par le snack : refusé
    await admin.from('tenants').update({ pay_online_enabled: false }).eq('id', t.id);
    const r5 = await createOrder(base(), client);
    assert.ok(!r5.ok && r5.error === 'payment');
    ok('paiement en ligne désactivé : commande refusée côté serveur');

    // 9bis. la fausse carte est interdite sur un vrai commerce (hors démonstration)
    await admin.from('tenants').update({ pay_online_enabled: true, is_demo: false }).eq('id', t.id);
    const rReal = await createOrder(base(), client);
    assert.ok(!rReal.ok && rReal.error === 'payment');
    await admin.from('tenants').update({ is_demo: true }).eq('id', t.id);
    ok('un restaurant réel ne peut jamais utiliser la fausse carte de démonstration');

    // 9ter. pause d'un snack : refusée côté serveur, avec la raison lue par le site
    await admin.from('tenants').update({ ordering_enabled: false, pause_message: { fr: 'Panne du four', en: 'Oven down' } }).eq('id', t.id);
    const paused = await createOrder(base({ paymentMethod: 'counter' }), client);
    assert.ok(!paused.ok && paused.error === 'paused');
    const pausedRow = (await admin.from('tenants').select('*').eq('id', t.id).single()).data!;
    const parsedPause = toPublicTenant(pausedRow).settings;
    assert.equal(parsedPause.orderingEnabled, false);
    assert.equal(parsedPause.pauseMessage?.fr, 'Panne du four');
    assert.equal(parsedPause.pauseMessage?.en, 'Oven down');
    await admin.from('tenants').update({ ordering_enabled: true, pause_message: null }).eq('id', t.id);
    assert.equal(toPublicTenant((await admin.from('tenants').select('*').eq('id', t.id).single()).data!).settings.pauseMessage, null);
    const resumed = await createOrder(base({ paymentMethod: 'counter' }), client);
    assert.ok(resumed.ok);
    ok('restaurant en pause : commande refusée, raison lue par le site, effacée à la reprise');

    // 10. panier invalide : les lignes fautives sont désignées
    await admin.from('tenants').update({ pay_online_enabled: true }).eq('id', t.id);
    const broken = line();
    broken.selections[group('Viandes').id] = [];
    const r6 = await createOrder(base({ lines: [line(), broken] }), client);
    assert.ok(!r6.ok && r6.error === 'invalid' && r6.badLines?.join() === '1');
    ok('panier modifié : la ligne fautive est désignée');

    // 11. confidentialité des données de paiement
    const anon = createClient<Database>(url, anonKey, opts);
    const tp = await anon.from('tenant_payments').select('*');
    assert.equal(tp.data?.length ?? 0, 0);
    const mp = await anon.rpc('mark_order_paid', { p_order: o1.id, p_intent: 'x', p_paid_cents: 800 });
    assert.ok(mp.error);
    ok('un visiteur ne peut ni lire les données Stripe ni marquer une commande payée');
  } finally {
    await admin.from('tenants').update({ opening_hours: originalHours, pay_online_enabled: true, is_demo: true, ordering_enabled: true, pause_message: null }).eq('id', t.id);
    await admin.from('orders').delete().eq('tenant_id', t.id).eq('customer_name', 'Test');
  }
}

async function closures() {
  console.log('Fermetures exceptionnelles et bandeau');
  const tz = 'Europe/Paris';
  const noon = new Date('2026-12-25T11:00:00Z');
  const list = parseClosures([
    { from: '2026-12-24', to: '2026-12-26', reason: { fr: '  Fêtes  ', en: 'Holidays' } },
    { from: '2026-12-30', to: '2026-12-29' }, // fin avant début : ignorée
    { from: 'n’importe quoi', to: '2026-12-31' }, // date invalide : ignorée
    'pas un objet',
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0]!.reason?.fr, 'Fêtes');
  assert.equal(activeClosure(list, tz, noon)?.to, '2026-12-26');
  assert.equal(activeClosure(list, tz, new Date('2026-12-26T22:30:00Z'))?.to, '2026-12-26'); // 23h30 à Paris le 26 : encore fermé
  assert.equal(activeClosure(list, tz, new Date('2026-12-26T23:30:00Z')), null); // 00h30 à Paris le 27 : rouvert
  assert.equal(activeClosure(list, tz, new Date('2026-12-23T22:59:00Z')), null);
  assert.equal(parseClosures(null).length, 0);
  assert.equal(formatYmd('2026-12-26', 'fr', 1), '27 décembre');
  assert.equal(formatYmd('2026-12-31', 'en', 1), '1 January');
  ok('fermetures : validation, bornes incluses, fuseau du restaurant, formats de date');

  const none = parseContent({}, 'Demo');
  assert.equal(none.notice, null);
  const withNotice = parseContent({ notice: { text: { fr: 'Promo ce soir', en: 'Tonight deal' }, until: '2026-12-31' } }, 'Demo');
  assert.equal(withNotice.notice?.until, '2026-12-31');
  assert.equal(parseContent({ notice: { text: { fr: '' }, until: '2026-12-31' } }, 'Demo').notice, null);
  assert.equal(parseContent({ notice: { text: { fr: 'x'.repeat(500) }, until: 'nimporte' } }, 'Demo').notice?.text.fr.length, 140);
  assert.equal(parseContent({ notice: { text: { fr: 'x' }, until: 'nimporte' } }, 'Demo').notice?.until, null);
  ok('bandeau : vide = aucun, texte borné à 140, date de fin invalide ignorée');

  // une commande est refusée pendant une fermeture, même si les horaires sont ouverts
  const { data: tenant } = await admin.from('tenants').select('*').eq('slug', 'demo').single();
  const t = tenant!;
  const allDay = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['00:00', '23:59']]]));
  const today = todayIn(t.timezone);
  await admin.from('tenants').update({ opening_hours: allDay, ordering_enabled: true, pay_counter_enabled: true, closures: [{ from: today, to: today, reason: { fr: 'Test' } }] }).eq('id', t.id);
  try {
    const catalog = await fetchCatalog(admin, t.id);
    const product = catalog.products.find((p) => p.name.fr === 'Tacos 2 viandes')!;
    const cfg: LineConfig = { productId: product.id, isMenu: false, quantity: 1, selections: validSelections(catalog, product, false), removed: [], note: '' };
    const res = await createOrder({ slug: 'demo', locale: 'fr', clientRef: crypto.randomUUID(), customerName: 'Test', diningMode: 'takeaway', paymentMethod: 'counter', lines: [cfg] }, { ip: '203.0.113.9', userAgent: 'check' });
    assert.ok(!res.ok && res.error === 'closed');
    ok('une fermeture exceptionnelle bloque les commandes côté serveur');
  } finally {
    await admin.from('tenants').update({ opening_hours: t.opening_hours, closures: [] }).eq('id', t.id);
    await admin.from('orders').delete().eq('tenant_id', t.id).eq('customer_name', 'Test');
  }
}

async function promos() {
  console.log('Codes promo');
  // règles pures
  assert.equal(normalizeCode(' sauce-15 € '), 'SAUCE15');
  assert.ok(isValidCode('MIDI') && !isValidCode('AB') && !isValidCode('a b c'));
  assert.equal(computeDiscount({ kind: 'percent', value: 10, minOrderCents: 0 }, 1250), 125);
  assert.equal(computeDiscount({ kind: 'amount', value: 200, minOrderCents: 0 }, 1250), 200);
  assert.equal(computeDiscount({ kind: 'amount', value: 5000, minOrderCents: 0 }, 1250), 1250); // jamais plus que le panier
  assert.equal(computeDiscount({ kind: 'percent', value: 100, minOrderCents: 0 }, 800), 800);
  assert.equal(computeDiscount({ kind: 'percent', value: 10, minOrderCents: 1500 }, 1250), 0); // minimum non atteint
  const row = { kind: 'percent' as const, value: 10, minOrderCents: 1000, active: true, startsOn: '2026-12-01', endsOn: '2026-12-31', maxUses: 2, usesCount: 1 };
  assert.ok(judgePromo(row, 1500, '2026-12-15').ok);
  assert.deepEqual(judgePromo(row, 1500, '2026-11-30'), { ok: false, reason: 'not_started' });
  assert.deepEqual(judgePromo(row, 1500, '2027-01-01'), { ok: false, reason: 'expired' });
  assert.deepEqual(judgePromo({ ...row, usesCount: 2 }, 1500, '2026-12-15'), { ok: false, reason: 'exhausted' });
  assert.deepEqual(judgePromo({ ...row, active: false }, 1500, '2026-12-15'), { ok: false, reason: 'inactive' });
  assert.deepEqual(judgePromo(row, 900, '2026-12-15'), { ok: false, reason: 'min_order' });
  ok('promo : calcul de la remise (plafonné au panier) et règles de validité');

  // de bout en bout : le serveur recalcule, l'usage est compté, la limite tient
  const { data: tenant } = await admin.from('tenants').select('*').eq('slug', 'demo').single();
  const t = tenant!;
  const allDay = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['00:00', '23:59']]]));
  await admin.from('tenants').update({ opening_hours: allDay, ordering_enabled: true, pay_counter_enabled: true, pay_online_enabled: true, closures: [] }).eq('id', t.id);
  await admin.from('promo_codes').delete().eq('tenant_id', t.id);
  try {
    const catalog = await fetchCatalog(admin, t.id);
    const product = catalog.products.find((p) => p.name.fr === 'Tacos 2 viandes')!;
    const group = (name: string) => Object.values(catalog.groups).find((g) => g.name.fr === name)!;
    const opt = (g: string, o: string) => group(g).options.find((x) => x.name.fr === o)!.id;
    const line = (): LineConfig => {
      const cfg: LineConfig = { productId: product.id, isMenu: false, quantity: 1, selections: validSelections(catalog, product, false), removed: [], note: '' };
      cfg.selections[group('Viandes').id] = [{ optionId: opt('Viandes', 'Kebab'), qty: 1 }, { optionId: opt('Viandes', 'Steak'), qty: 1 }];
      return cfg;
    };
    let device = 0; // un appareil différent par commande : on teste les codes, pas l'anti-abus (5 commandes en attente max)
    const place = (over: Record<string, unknown> = {}) =>
      createOrder({ slug: 'demo', locale: 'fr', clientRef: crypto.randomUUID(), customerName: 'Test', diningMode: 'takeaway', paymentMethod: 'counter', lines: [line()], ...over }, { ip: `203.0.113.${100 + device++}`, userAgent: 'check-promo' });
    const rowOf = async (token: string) => (await admin.from('orders').select('*').eq('public_token', token).single()).data!;
    const uses = async (code: string) => (await admin.from('promo_codes').select('uses_count').eq('tenant_id', t.id).eq('code', code).single()).data!.uses_count;

    const promo = (code: string, kind: 'percent' | 'amount', value: number, over: Record<string, unknown> = {}) => ({
      tenant_id: t.id, code, kind, value, min_order_cents: 0, active: true, max_uses: null, starts_on: null, ends_on: null, ...over,
    });
    const ins = await admin.from('promo_codes').insert([
      promo('DIX', 'percent', 10),
      promo('UNSEUL', 'amount', 100, { max_uses: 1 }),
      promo('PAUSE', 'percent', 50, { active: false }),
      promo('GROS', 'amount', 100, { min_order_cents: 99_999 }),
    ]);
    assert.ok(!ins.error, ins.error?.message);

    const base = await place();
    assert.ok(base.ok);
    const baseRow = base.ok ? await rowOf(base.token) : null;
    const subtotal = baseRow!.subtotal_cents;
    assert.equal(baseRow!.discount_cents, 0);

    const a = await place({ promoCode: 'dix' }); // casse et espaces tolérés
    assert.ok(a.ok, JSON.stringify(a));
    const aRow = a.ok ? await rowOf(a.token) : null;
    assert.equal(aRow!.discount_cents, Math.round(subtotal / 10));
    assert.equal(aRow!.total_cents, subtotal - aRow!.discount_cents);
    assert.equal(aRow!.promo_code, 'DIX');
    assert.equal(await uses('DIX'), 1);
    ok('un code est revérifié et la remise recalculée par le serveur');

    // même commande renvoyée : l'usage n'est pas compté deux fois
    const ref = crypto.randomUUID();
    await place({ promoCode: 'DIX', clientRef: ref });
    await place({ promoCode: 'DIX', clientRef: ref });
    assert.equal(await uses('DIX'), 2);
    ok('un double envoi ne consomme le code qu’une fois');

    // limite d'utilisations : le deuxième client est refusé
    const first = await place({ promoCode: 'UNSEUL' });
    assert.ok(first.ok);
    const second = await place({ promoCode: 'UNSEUL' });
    assert.ok(!second.ok && second.error === 'promo');
    assert.equal(await uses('UNSEUL'), 1);
    // en parallèle : un seul des deux obtient le dernier passage
    await admin.from('promo_codes').update({ uses_count: 0 }).eq('tenant_id', t.id).eq('code', 'UNSEUL');
    const race = await Promise.all([place({ promoCode: 'UNSEUL' }), place({ promoCode: 'UNSEUL' })]);
    assert.equal(race.filter((r) => r.ok).length, 1);
    assert.equal(await uses('UNSEUL'), 1);
    ok('limite d’utilisations : jamais dépassée, même avec deux commandes simultanées');

    for (const code of ['PAUSE', 'GROS', 'INCONNU']) {
      const r = await place({ promoCode: code });
      assert.ok(!r.ok && r.error === 'promo', code);
    }
    ok('code en pause, minimum non atteint ou inconnu : commande refusée');

    // paiement en ligne : le montant à payer est le total remisé
    const online = await place({ promoCode: 'DIX', paymentMethod: 'online' });
    assert.ok(online.ok);
    if (online.ok) {
      const o = await rowOf(online.token);
      const wrong = await admin.rpc('mark_order_paid', { p_order: o.id, p_intent: 'pi_test', p_paid_cents: o.subtotal_cents });
      assert.equal(wrong.data, false); // payer le prix SANS remise ne valide pas la commande
      const right = await admin.rpc('mark_order_paid', { p_order: o.id, p_intent: 'pi_test', p_paid_cents: o.total_cents });
      assert.equal(right.data, true);
    }
    ok('paiement en ligne : le montant attendu est le total remisé');

    const anon = createClient<Database>(url, anonKey, opts);
    const peek = await anon.from('promo_codes').select('*');
    assert.equal(peek.data?.length ?? 0, 0);
    ok('un visiteur ne peut pas lire la liste des codes');
  } finally {
    await admin.from('promo_codes').delete().eq('tenant_id', t.id);
    await admin.from('tenants').update({ opening_hours: t.opening_hours, closures: [], pay_online_enabled: t.pay_online_enabled }).eq('id', t.id);
    await admin.from('orders').delete().eq('tenant_id', t.id).eq('customer_name', 'Test');
  }
}

async function abuseGuard() {
  console.log('Anti-abus des commandes (Wi-Fi du restaurant)');
  const { data: tenant } = await admin.from('tenants').select('*').eq('slug', 'demo').single();
  const t = tenant!;
  const allDay = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['00:00', '23:59']]]));
  await admin.from('tenants').update({ opening_hours: allDay, ordering_enabled: true, pay_counter_enabled: true, pay_online_enabled: true, closures: [] }).eq('id', t.id);
  await admin.from('orders').delete().eq('tenant_id', t.id).eq('customer_name', 'Test');
  try {
    const catalog = await fetchCatalog(admin, t.id);
    const product = catalog.products.find((p) => p.name.fr === 'Tacos 2 viandes')!;
    const group = (name: string) => Object.values(catalog.groups).find((g) => g.name.fr === name)!;
    const opt = (g: string, o: string) => group(g).options.find((x) => x.name.fr === o)!.id;
    const line = (): LineConfig => {
      const cfg: LineConfig = { productId: product.id, isMenu: false, quantity: 1, selections: validSelections(catalog, product, false), removed: [], note: '' };
      cfg.selections[group('Viandes').id] = [{ optionId: opt('Viandes', 'Kebab'), qty: 1 }, { optionId: opt('Viandes', 'Steak'), qty: 1 }];
      return cfg;
    };
    const place = (ip: string, over: Record<string, unknown> = {}, ua = 'check-abuse') =>
      createOrder({ slug: 'demo', locale: 'fr', clientRef: crypto.randomUUID(), customerName: 'Test', diningMode: 'takeaway', paymentMethod: 'counter', lines: [line()], ...over }, { ip, userAgent: ua });

    // 1. un même appareil : 5 paiements en ligne abandonnés, le 6e est refusé
    const dev = crypto.randomUUID();
    for (let i = 0; i < 5; i++) assert.ok((await place('198.51.100.1', { paymentMethod: 'online', deviceId: dev })).ok, `en ligne n°${i + 1}`);
    const sixth = await place('198.51.100.1', { paymentMethod: 'online', deviceId: dev });
    assert.ok(!sixth.ok && sixth.error === 'rate_limited');
    ok('un même appareil ne peut pas laisser plus de 5 paiements en ligne abandonnés');

    // 2. les commandes au comptoir de ce même appareil ne sont jamais gênées par cette limite
    for (let i = 0; i < 8; i++) assert.ok((await place('198.51.100.1', { deviceId: dev })).ok, `comptoir n°${i + 1}`);
    ok('les commandes au comptoir ne comptent pas dans la limite par appareil');

    // 3. même Wi-Fi (même adresse), même modèle de téléphone, appareils différents : aucune gêne
    for (let i = 0; i < 7; i++) assert.ok((await place('198.51.100.2', { paymentMethod: 'online', deviceId: crypto.randomUUID() }, 'iPhone-identique')).ok, `téléphone n°${i + 1}`);
    ok('plusieurs clients sur le Wi-Fi du restaurant, même modèle de téléphone : tous peuvent commander');

    // 4. plafond du réseau : vise les envois automatiques, très au-dessus d'un usage réel
    for (let i = 0; i < 40; i++) assert.ok((await place('198.51.100.3', { deviceId: crypto.randomUUID() })).ok, `réseau n°${i + 1}`);
    const flood = await place('198.51.100.3', { deviceId: crypto.randomUUID() });
    assert.ok(!flood.ok && flood.error === 'rate_limited');
    ok('plafond par réseau : 40 commandes en attente en 30 minutes, jamais atteint par un vrai restaurant');

    // 5. RGPD : l'empreinte réseau part avec les autres données personnelles
    const old = await place('198.51.100.4');
    assert.ok(old.ok);
    if (old.ok) {
      const row = (await admin.from('orders').select('id, ip_hash, net_hash').eq('public_token', old.token).single()).data!;
      assert.ok(row.ip_hash && row.net_hash);
      await admin.from('orders').update({ created_at: new Date(Date.now() - 40 * 86_400_000).toISOString() }).eq('id', row.id);
      await admin.rpc('anonymize_old_orders', { p_days: 30 });
      const after = (await admin.from('orders').select('ip_hash, net_hash, customer_name').eq('id', row.id).single()).data!;
      assert.equal(after.ip_hash, null);
      assert.equal(after.net_hash, null);
      assert.equal(after.customer_name, 'Client supprimé');
    }
    ok('l’anonymisation RGPD efface aussi l’empreinte réseau');
  } finally {
    await admin.from('orders').delete().eq('tenant_id', t.id).or('customer_name.eq.Test,customer_name.eq.Client supprimé');
    await admin.from('tenants').update({ opening_hours: t.opening_hours, closures: [], pay_online_enabled: t.pay_online_enabled }).eq('id', t.id);
  }
}


/** Panier partagé : une seule copie pour toutes les pages ouvertes (bug « panier vide » après une commande). */
function cartSharing() {
  console.log('Panier partagé entre les pages');
  const disk = new Map<string, string>();
  const storage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v) };
  const make = () =>
    createPersistedStore<string[]>({
      key: (slug) => `cart:${slug}`,
      empty: [],
      parse: (raw) => (raw ? (JSON.parse(raw) as string[]) : []),
      serialize: (v) => JSON.stringify(v),
      storage: () => storage,
    });
  const store = make();

  // deux « pages » (accueil et caisse) lisent la même copie
  const seen: string[][] = [];
  const stop = store.subscribe(() => seen.push(store.get('demo')));
  store.update('demo', (p) => [...p, 'frites']);
  assert.deepEqual(store.get('demo'), ['frites']);
  assert.equal(seen.length, 1);
  ok('un ajout est vu tout de suite par toutes les pages abonnées');

  // commande terminée : on vide ; une page « cachée » qui se réaffiche ne peut pas remettre l'ancien contenu
  store.update('demo', () => []);
  store.update('demo', (p) => [...p, 'cheddar']);
  assert.deepEqual(store.get('demo'), ['cheddar']);
  assert.deepEqual(JSON.parse(disk.get('cart:demo')!), ['cheddar']);
  ok('après une commande, le nouveau panier n’est jamais écrasé par un ancien');

  // un changement sans effet n'écrit rien et ne réveille personne
  const before = seen.length;
  store.update('demo', (p) => p);
  assert.equal(seen.length, before);
  ok('un changement sans effet n’écrit rien');

  // les snacks ne se mélangent pas
  assert.deepEqual(store.get('autre'), []);
  ok('chaque restaurant a son propre panier');
  stop();

  // rechargement de la page : on relit ce qui est enregistré ; contenu abîmé = panier vide, jamais d'erreur
  assert.deepEqual(make().get('demo'), ['cheddar']);
  disk.set('cart:demo', '{pas du json');
  assert.throws(() => JSON.parse(disk.get('cart:demo')!));
  const safe = createPersistedStore<string[]>({
    key: (slug) => `cart:${slug}`,
    empty: [],
    parse: (raw) => {
      try {
        return raw ? (JSON.parse(raw) as string[]) : [];
      } catch {
        return [];
      }
    },
    serialize: (v) => JSON.stringify(v),
    storage: () => storage,
  });
  assert.deepEqual(safe.get('demo'), []);
  ok('le panier survit au rechargement ; un stockage abîmé donne un panier vide');

  // stockage bloqué (navigation privée) : le panier reste utilisable en mémoire
  const blocked = createPersistedStore<string[]>({
    key: (slug) => `cart:${slug}`,
    empty: [],
    parse: () => [],
    serialize: (v) => JSON.stringify(v),
    storage: () => ({ getItem: () => { throw new Error('bloqué'); }, setItem: () => { throw new Error('bloqué'); } }),
  });
  blocked.update('demo', (p) => [...p, 'tacos']);
  assert.deepEqual(blocked.get('demo'), ['tacos']);
  ok('stockage bloqué : le panier reste en mémoire');
}

async function main() {
  cartSharing();
  await pricing();
  await security();
  await passwords();
  await delivery();
  await payments();
  await closures();
  await promos();
  await abuseGuard();
  console.log(`\n${passed} vérifications réussies.`);
}

main().catch((e) => {
  console.error('\nÉCHEC :', e instanceof Error ? e.message : e);
  process.exit(1);
});
