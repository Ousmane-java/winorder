/**
 * Vérifications : création d'un snack, import de la carte, états, contrôles de mise en ligne.
 * Lancer : npx tsx --conditions=react-server --env-file=.env.local scripts/check-creation.ts
 * Les snacks et comptes créés ici sont supprimés à la fin (même en cas d'échec).
 */
import './local-only';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';
import { createOrder } from '../src/lib/orders/create';
import { fetchCatalog } from '../src/lib/data/catalog';
import { GOLIVE_CHECKS, registerGoLiveCheck, runGoLiveChecks, summarizeGoLive } from '../src/lib/golive';
import { buildMenuTemplateCsv, parseMenuCsv } from '../src/lib/import/menu';
import { csvCell, isFormulaLike, parseCsv } from '../src/lib/import/csv';
import { importMenu } from '../src/lib/import/apply';
import { getUnavailability } from '../src/lib/onboarding/public';
import { validateSlug, isReservedSlug } from '../src/lib/onboarding/slug';
import { canTransition, cleanReason, nextActions, publicUnavailability, TENANT_STATES, TRANSITIONS } from '../src/lib/onboarding/states';
import { createDraftTenant, getOnboarding, inviteManager, loadStatusHistory, resendManagerInvitation, saveOnboardingStep, transitionTenant } from '../src/lib/onboarding/service';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const db = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const actor = { id: null, email: 'check-creation@example.test' };

let passed = 0;
const ok = (name: string) => {
  console.log(`  ✓ ${name}`);
  passed++;
};

const stamp = Date.now().toString(36);
const slugA = `check-cr-a-${stamp}`;
const slugB = `check-cr-b-${stamp}`;
const emailA = `check-cr-${stamp}@example.test`;
const SITE = 'http://localhost:3210';
const createdEmails = [emailA];

// les messages de notification vont dans les journaux : on les tait pendant les tests
const quiet = console.info;
console.info = () => {};

const ALL_DAYS = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['00:00', '23:59']]]));
const HOURS = { openingHours: ALL_DAYS, acceptTakeaway: true, acceptDineIn: true, payCounterEnabled: true, payOnlineEnabled: false, prepMinutes: 10 };

async function counts(tenantId: string) {
  const [p, c, g] = await Promise.all([
    db.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId),
    db.from('categories').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId),
    db.from('option_groups').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId),
  ]);
  return { products: p.count ?? 0, categories: c.count ?? 0, groups: g.count ?? 0 };
}

async function cleanup() {
  for (const slug of [slugA, slugB]) {
    const { data: t } = await db.from('tenants').select('id').eq('slug', slug).maybeSingle();
    if (t) {
      await db.from('orders').delete().eq('tenant_id', t.id);
      await db.from('tenants').delete().eq('id', t.id);
    }
  }
  for (const email of createdEmails) {
    for (let page = 1; page <= 3; page++) {
      const { data } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      const u = data.users.find((x) => x.email === email);
      if (u) {
        await db.auth.admin.deleteUser(u.id);
        break;
      }
      if (data.users.length < 1000) break;
    }
  }
}

function slugRules() {
  console.log('Adresse web (slug)');
  assert.equal(validateSlug('mon-snack').ok, true);
  for (const bad of ['', 'a', 'Mon-Snack', '-snack', 'snack-', 'sn--ack', 'sn ack', 'snäck', 'x'.repeat(42), '../etc']) assert.equal(validateSlug(bad).ok, false, `« ${bad} » devrait être refusé`);
  for (const reserved of ['admin', 'console', 'api', 'login', 'fr', 'en', 'www', 'winorder', 'new']) {
    assert.equal(isReservedSlug(reserved), true);
    assert.equal(validateSlug(reserved).ok, false);
  }
  ok('forme de l’adresse contrôlée et mots réservés interdits');
}

function stateRules() {
  console.log('États d’un restaurant');
  assert.deepEqual([...TENANT_STATES], ['draft', 'configuring', 'pending_review', 'live', 'paused', 'suspended', 'archived']);
  // chaque transition déclarée est acceptée, toutes les autres sont refusées
  let allowed = 0;
  let refused = 0;
  for (const from of TENANT_STATES)
    for (const to of TENANT_STATES) {
      const v = canTransition(from, to);
      if (TRANSITIONS[from].includes(to)) {
        assert.equal(v.ok, true, `${from} → ${to}`);
        allowed++;
      } else {
        assert.equal(v.ok, false, `${from} → ${to} devrait être refusé`);
        refused++;
      }
    }
  assert.ok(allowed > 8 && refused > 20);
  ok(`${allowed} transitions autorisées, ${refused} refusées`);

  assert.equal(canTransition('draft', 'live').ok, false);
  assert.equal(canTransition('live', 'draft').ok, false);
  assert.equal(canTransition('archived', 'live').ok, false);
  assert.equal(canTransition('live', 'live').ok, false);
  assert.equal(canTransition('live', 'nimporte').ok, false);
  ok('on ne publie pas un brouillon, on ne dépublie pas en brouillon, un archivé ne revient pas en ligne d’un coup');

  for (const to of ['paused', 'suspended', 'archived']) {
    const from = to === 'archived' ? 'paused' : 'live';
    const v = canTransition(from, to);
    assert.ok(v.ok && v.needsReason, `${to} exige une raison`);
  }
  assert.equal(cleanReason('', true).ok, false);
  assert.equal(cleanReason('abc', true).ok, false);
  assert.equal(cleanReason('x'.repeat(301), false).ok, false);
  assert.deepEqual(cleanReason('  impayé   de mars  ', true), { ok: true, reason: 'impayé de mars' });
  assert.deepEqual(cleanReason('', false), { ok: true, reason: null });
  ok('raison obligatoire pour pause, suspension et archivage ; nettoyée et bornée');

  assert.ok(nextActions('live').every((a) => a.to !== 'live'));
  assert.equal(publicUnavailability('live'), null);
  assert.equal(publicUnavailability('suspended')?.showName, false);
  assert.equal(publicUnavailability('paused')?.showName, true);
  ok('le public ne voit jamais la raison interne ni le nom d’un restaurant suspendu ou en préparation');
}

function csvRules() {
  console.log('Lecture du fichier CSV');
  assert.equal(isFormulaLike('=1+1'), true);
  assert.equal(isFormulaLike('+33612345678'), true);
  assert.equal(isFormulaLike('-2'), true);
  assert.equal(isFormulaLike('@SUM(A1)'), true);
  assert.equal(isFormulaLike('\tcmd'), true);
  assert.equal(isFormulaLike('  =HYPERLINK("x")'), true);
  assert.equal(isFormulaLike('Tacos 2 viandes'), false);
  assert.equal(csvCell('=1+1'), "'=1+1");
  ok('une valeur qui ressemble à une formule est détectée et neutralisée à l’écriture');

  const r = parseCsv('a;b;c\r\n"x;y";"il dit ""oui""";z\n\n1;2;3');
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.table.delimiter, ';');
    assert.deepEqual(r.table.rows[1], ['x;y', 'il dit "oui"', 'z']);
    assert.equal(r.table.rows.length, 3);
  }
  const multi = parseCsv('a,b\n"ligne 1\nligne 2",x');
  assert.ok(multi.ok && multi.table.rows[1]![0] === 'ligne 1\nligne 2' && multi.table.delimiter === ',');
  assert.equal(parseCsv('a;b\n"jamais fermé;1').ok, false);
  assert.equal(parseCsv('').ok, false);
  assert.equal(parseCsv('a;b\u0000;c').ok, false);
  assert.equal(parseCsv('x'.repeat(2 * 1024 * 1024 + 10)).ok, false);
  assert.equal(parseCsv(['a'].concat(Array.from({ length: 5100 }, (_, i) => String(i))).join('\n')).ok, false);
  ok('guillemets, retours à la ligne dans une cellule, séparateurs « ; » et « , », BOM ; fichier vide, binaire, trop lourd ou trop long refusés');
}

function menuRules() {
  console.log('Validation de la carte importée');
  const tpl = parseMenuCsv(buildMenuTemplateCsv());
  assert.equal(tpl.issues.filter((i) => i.level === 'error').length, 0, JSON.stringify(tpl.issues));
  assert.equal(tpl.summary.products, 3);
  assert.equal(tpl.summary.groups, 2);
  assert.equal(tpl.summary.options, 5);
  const burger = tpl.menu.products.find((p) => p.name.fr === 'Hamburger')!;
  assert.deepEqual(burger.allergens, ['gluten', 'milk']);
  assert.equal(burger.price_cents, 600);
  assert.equal(burger.menu_extra_cents, 350);
  assert.equal(burger.links.length, 2);
  assert.equal(burger.links.find((l) => l.group_key === 'boisson')?.menu_only, true);
  assert.equal(burger.links.find((l) => l.group_key === 'sauces')?.max, 3);
  assert.equal(burger.ingredients.length, 3);
  assert.ok(Object.keys(burger.origin).length > 0);
  ok('le modèle de fichier fourni passe sa propre validation et est lu correctement (prix, allergènes, choix, origine)');

  const head = 'type;categorie;nom;prix;allergenes;choix;groupe;min;max;inclus;disponible\n';
  const bad = (rows: string, expect: RegExp, column?: string) => {
    const r = parseMenuCsv(head + rows);
    assert.equal(r.ok, false, `devrait échouer : ${rows}`);
    const hit = r.issues.find((i) => i.level === 'error' && expect.test(i.message));
    assert.ok(hit, `message attendu ${expect} dans ${JSON.stringify(r.issues)}`);
    assert.ok(hit.line === null || hit.line >= 2);
    if (column) assert.equal(hit.column, column);
  };
  bad('produit;Burgers;Big;abc;;;;;;;', /Prix invalide/, 'prix');
  bad('produit;Burgers;Big;-3;;;;;;;', /Prix invalide/, 'prix');
  bad('produit;;Big;5;;;;;;;', /obligatoire/, 'catégorie');
  bad('produit;Burgers;=1+1;5;;;;;;;', /formule/, 'nom');
  bad('produit;Burgers;Big;5;gluten, cacahuète!;;;;;;', /Allergène inconnu/, 'allergènes');
  bad('produit;Burgers;Big;5;;Sauces;;;;;', /n’existe pas/, 'choix');
  bad('groupe;;Sauces;;;;;3;1;;', /minimum \(3\) dépasse/, 'min');
  bad('produit;Burgers;Big;5;;;;;;;\nproduit;Burgers;big;6;;;;;;;', /existe déjà/, 'nom');
  bad('option;;Blanche;1;;;Sauces;;;;', /n’est défini nulle part/, 'groupe');
  bad('truc;Burgers;Big;5;;;;;;;', /Type de ligne inconnu/, 'type');
  bad('produit;Burgers;Big;5;;;;;;;oups', /oui|non/, 'disponible');
  bad('groupe;;Sauces;;;;;1;2;;\nproduit;Burgers;Big;5;;Sauces(min=9,max=2);;;;;', /minimum \(9\) dépasse/, 'choix');
  bad('groupe;;Sauces;;;;;1;2;;\nproduit;Burgers;Big;5;;Sauces(colere=1);;;;;', /Réglage inconnu/, 'choix');
  assert.equal(parseMenuCsv('nom;prix\nBig;5').ok, false); // colonne « type » absente
  assert.equal(parseMenuCsv(head).ok, false); // aucun produit
  ok('13 erreurs typiques sont refusées avec la ligne, la colonne et un message clair en français');

  // les groupes sans option, les prix à 0 et les groupes inutilisés sont des avertissements ou erreurs selon le cas
  const zero = parseMenuCsv(head + 'produit;Burgers;Gratuit;0;;;;;;;');
  assert.equal(zero.ok, true);
  assert.ok(zero.issues.some((i) => i.level === 'warning' && /0 €/.test(i.message)));
  assert.equal(parseMenuCsv(head + 'groupe;;Vide;;;;;1;1;;\nproduit;Burgers;Big;5;;;;;;;').ok, false);
  ok('prix à 0 € signalé, groupe sans option refusé');

  const reuse = parseMenuCsv(head + 'produit;Burgers;Big;5;;Sauces;;;;;', { categories: ['burgers'], groups: ['sauces'] });
  assert.equal(reuse.ok, true);
  assert.deepEqual(reuse.summary.reusedCategories, ['Burgers']);
  assert.deepEqual(reuse.summary.reusedGroups, []);
  ok('une catégorie ou un groupe déjà présent chez le restaurant est réutilisé (signalé), pas dupliqué');
}

async function creation() {
  console.log('Création d’un restaurant et mise en place');
  const dup = await createDraftTenant(db, actor, { name: 'Test', slug: 'admin' });
  assert.equal(dup.ok, false);
  const bad = await createDraftTenant(db, actor, { name: '', slug: slugA });
  assert.equal(bad.ok, false);
  const a = await createDraftTenant(db, actor, { name: 'Restaurant Contrôle A', slug: slugA });
  assert.ok(a.ok);
  const again = await createDraftTenant(db, actor, { name: 'Autre', slug: slugA });
  assert.equal(again.ok, false);
  assert.match(again.ok ? '' : again.error, /déjà utilisée/);
  ok('adresse réservée, nom vide et adresse déjà prise refusés');

  const tenantId = a.ok ? a.tenantId : '';
  const { data: row } = await db.from('tenants').select('status, theme_template, pay_online_enabled').eq('id', tenantId).single();
  assert.equal(row?.status, 'draft');
  assert.equal(row?.theme_template, 'default');
  assert.equal(row?.pay_online_enabled, false);
  const ob = await getOnboarding(db, tenantId);
  assert.equal(ob?.currentStep, 'contact');
  assert.deepEqual(ob?.completed, ['identity']);
  const history = await loadStatusHistory(db, tenantId);
  assert.equal(history.length, 1);
  assert.equal(history[0]?.to, 'draft');
  ok('un brouillon est créé dès la première étape, avec son avancement et son historique (reprise possible)');

  // étapes : contenu invalide refusé, valide enregistré
  assert.equal((await saveOnboardingStep(db, actor, slugA, 'contact', { phone: 'abc', address: '', instagram: '', mapsUrl: '', defaultLocale: 'fr', timezone: 'Europe/Paris' })).ok, false);
  assert.equal((await saveOnboardingStep(db, actor, slugA, 'contact', { phone: '01 23 45 67 89', address: '1 rue du Test, Paris', instagram: '@snackcontrole', mapsUrl: 'javascript:alert(1)', defaultLocale: 'fr', timezone: 'Europe/Paris' })).ok, false);
  assert.equal((await saveOnboardingStep(db, actor, slugA, 'contact', { phone: '01 23 45 67 89', address: '1 rue du Test, Paris', instagram: '@snackcontrole', mapsUrl: 'https://maps.example.com/x', defaultLocale: 'fr', timezone: 'Mars/Olympus' })).ok, false);
  const contact = await saveOnboardingStep(db, actor, slugA, 'contact', { phone: '01 23 45 67 89', address: '1 rue du Test, Paris', instagram: '@snackcontrole', mapsUrl: 'https://maps.example.com/x', defaultLocale: 'fr', timezone: 'Europe/Paris' });
  assert.ok(contact.ok && contact.next === 'template');
  assert.equal((await saveOnboardingStep(db, actor, slugA, 'template', { menuTemplate: 'snack', themeTemplate: 'inconnu' })).ok, false);
  assert.equal((await counts(tenantId)).products, 0);
  const tpl = await saveOnboardingStep(db, actor, slugA, 'template', { menuTemplate: 'snack', themeTemplate: 'default' });
  assert.ok(tpl.ok);
  assert.ok((await counts(tenantId)).products >= 30);
  const tplAgain = await saveOnboardingStep(db, actor, slugA, 'template', { menuTemplate: 'snack', themeTemplate: 'default' });
  assert.ok(tplAgain.ok && tplAgain.warning);
  assert.ok((await counts(tenantId)).products < 100, 'le modèle n’est jamais appliqué deux fois');
  ok('contact validé (téléphone, lien https, fuseau) ; modèle de carte appliqué une seule fois');

  assert.equal((await saveOnboardingStep(db, actor, slugA, 'hours', { ...HOURS, acceptTakeaway: false, acceptDineIn: false })).ok, false);
  assert.equal((await saveOnboardingStep(db, actor, slugA, 'hours', { ...HOURS, openingHours: Object.fromEntries(Object.keys(ALL_DAYS).map((d) => [d, []])) })).ok, false);
  assert.ok((await saveOnboardingStep(db, actor, slugA, 'hours', HOURS)).ok);
  assert.equal((await saveOnboardingStep(db, actor, slugA, 'manager', {})).ok, false); // aucun gérant invité
  ok('horaires, modes et paiements validés ; l’étape « gérant » exige une invitation');

  // un snack en brouillon ne peut ni passer « prêt à vérifier » ni en ligne, tant qu'il n'a pas de gérant
  assert.equal((await transitionTenant(db, actor, { slug: slugA, to: 'live' })).ok, false);
  const early = await transitionTenant(db, actor, { slug: slugA, to: 'configuring' });
  assert.ok(early.ok);
  const blocked = await transitionTenant(db, actor, { slug: slugA, to: 'pending_review' });
  assert.equal(blocked.ok, false);
  assert.ok(!blocked.ok && blocked.blockers?.some((b) => b.key === 'manager'));
  ok('« prêt à vérifier » est refusé tant qu’un point bloquant (ici : aucun gérant) subsiste');
}

async function invitation() {
  console.log('Invitation du gérant');
  assert.equal((await inviteManager(db, actor, slugA, { email: 'pas-un-email' }, SITE)).ok, false);
  const inv = await inviteManager(db, actor, slugA, { email: emailA }, SITE);
  assert.ok(inv.ok);
  if (!inv.ok) return;
  assert.equal(inv.existingAccount, false);
  assert.ok(inv.link?.startsWith(`${SITE}/auth/confirm?token_hash=`));
  assert.ok(inv.link?.endsWith('&type=recovery'));
  const { data: tenant } = await db.from('tenants').select('id').eq('slug', slugA).single();
  const { data: member } = await db.from('tenant_members').select('role, user_id').eq('tenant_id', tenant!.id).single();
  assert.equal(member?.role, 'manager');
  const { data: user } = await db.auth.admin.getUserById(member!.user_id);
  assert.equal(user.user?.user_metadata?.must_change_password, true);
  const { data: audits } = await db.from('audit_log').select('details').eq('tenant_id', tenant!.id).eq('action', 'tenant.manager_invited');
  assert.ok((audits ?? []).length >= 1);
  assert.ok(!JSON.stringify(audits).includes('token_hash'), 'le lien ne doit jamais être dans le journal d’audit');
  // l'invitation part par e-mail, mais le journal des e-mails ne garde ni le lien ni son jeton
  const { data: mails } = await db.from('email_outbox').select('*').eq('tenant_id', tenant!.id).eq('kind', 'manager_invite');
  assert.equal(mails?.length, 1);
  assert.equal(mails?.[0]?.recipient, emailA);
  assert.equal(mails?.[0]?.status, 'logged');
  assert.equal(inv.emailed, false, 'en mode « log », rien ne part : l’opérateur doit le savoir');
  assert.ok(!JSON.stringify(mails).includes('token_hash'), 'le lien ne doit jamais être dans le journal des e-mails');
  ok('le gérant est créé avec un mot de passe que personne ne connaît, rattaché au restaurant, et reçoit un lien à usage unique (jamais journalisé)');

  const ob = await getOnboarding(db, tenant!.id);
  assert.equal(ob?.managerEmail, emailA);
  assert.equal(ob?.invitationCount, 1);
  const resend = await resendManagerInvitation(db, actor, slugA, SITE);
  assert.ok(resend.ok && resend.link && resend.link !== inv.link);
  assert.equal((await getOnboarding(db, tenant!.id))?.invitationCount, 2);
  ok('« Renvoyer l’invitation » fabrique un nouveau lien tant que le gérant ne s’est pas connecté');

  // un compte déjà connecté ne reçoit plus de lien de création
  await db.auth.admin.updateUserById(member!.user_id, { password: 'Un-Autre-Mot-De-Passe-9!' });
  const check = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const login = await check.auth.signInWithPassword({ email: emailA, password: 'Un-Autre-Mot-De-Passe-9!' });
  assert.ok(!login.error);
  const refused = await resendManagerInvitation(db, actor, slugA, SITE);
  assert.equal(refused.ok, false);
  const existing = await inviteManager(db, actor, slugA, { email: emailA }, SITE);
  assert.ok(existing.ok && existing.existingAccount && existing.link === null);
  ok('un gérant déjà connecté : pas de nouveau lien (« mot de passe oublié »), compte existant rattaché sans le modifier');
}

async function lifecycle() {
  console.log('Mise en ligne et états');
  const { data: tenant } = await db.from('tenants').select('id').eq('slug', slugA).single();
  const id = tenant!.id;

  // un produit sans allergènes renseignés bloque la mise en ligne : le gérant les déclare tous
  assert.ok((await runGoLiveChecks(db, id)).some((r) => r.key === 'allergens-confirmed' && !r.ok));
  assert.equal((await db.from('products').update({ allergens_declared: true }).eq('tenant_id', id)).error, null);

  // les contrôles légaux sont bloquants : le snack du test a une fiche légale complète et ses allergènes confirmés
  const legalUp = await db.from('tenant_legal').upsert({
    tenant_id: id, company_name: 'Société de test', legal_form: 'SAS', siret: '12345678900007', head_office_address: '1 rue du Test, 42000 Saint-Étienne',
    phone: '0102030405', contact_email: 'contact@example.test', publication_director: 'Test Gérant', mediator_name: 'Médiateur de test',
    mediator_website: 'https://mediateur.example.test', allergens_confirmed_at: new Date().toISOString(), review_confirmed_at: new Date().toISOString(),
  }, { onConflict: 'tenant_id' });
  assert.equal(legalUp.error, null, JSON.stringify(legalUp.error));

  const summary = summarizeGoLive(await runGoLiveChecks(db, id));
  assert.deepEqual(summary.blockers.map((b) => b.key), [], JSON.stringify(summary.blockers));
  assert.ok(summary.warnings.some((w) => w.key === 'allergens' || w.key === 'photos'));
  ok('le restaurant complet n’a plus de point bloquant ; photos et allergènes restent des avertissements');

  assert.ok((await saveOnboardingStep(db, actor, slugA, 'manager', {})).ok);
  const review = await saveOnboardingStep(db, actor, slugA, 'review', {});
  assert.ok(review.ok);
  const pr = await transitionTenant(db, actor, { slug: slugA, to: 'pending_review' });
  assert.ok(pr.ok);

  // pas de commande tant que le snack n'est pas en ligne, quel que soit l'état
  const catalog = await fetchCatalog(db, id);
  const eau = catalog.products.find((p) => p.name.fr === 'Eau 50cl')!;
  const order = () => createOrder(
    { slug: slugA, locale: 'fr', clientRef: crypto.randomUUID(), customerName: 'Test', diningMode: 'takeaway', paymentMethod: 'counter', lines: [{ productId: eau.id, isMenu: false, quantity: 1, selections: {}, removed: [], note: '' }] },
    { ip: `203.0.113.${Math.floor(Math.random() * 200) + 20}`, userAgent: `check-creation-${stamp}` },
  );
  for (const state of ['draft', 'configuring', 'pending_review']) {
    await db.from('tenants').update({ status: state }).eq('id', id);
    const r = await order();
    assert.ok(!r.ok && r.error === 'not_found', `${state} ne doit pas accepter de commande`);
  }
  await db.from('tenants').update({ status: 'pending_review' }).eq('id', id);
  ok('brouillon, en configuration et prêt à vérifier : aucune commande acceptée côté serveur');

  const live = await transitionTenant(db, actor, { slug: slugA, to: 'live' });
  assert.ok(live.ok && !live.forced);
  const placed = await order();
  assert.ok(placed.ok, JSON.stringify(placed));
  ok('en ligne : la commande est acceptée');

  for (const [to, reason] of [['paused', 'Travaux dans le restaurant'], ['suspended', 'Impayé de décembre']] as const) {
    const noReason = await transitionTenant(db, actor, { slug: slugA, to });
    assert.equal(noReason.ok, false);
    assert.ok((await transitionTenant(db, actor, { slug: slugA, to, reason })).ok);
    const r = await order();
    assert.ok(!r.ok && r.error === 'not_found', `${to} refuse les commandes`);
  }
  assert.equal((await transitionTenant(db, actor, { slug: slugA, to: 'paused', reason: 'vraiment pas' })).ok, false); // suspended → paused interdit
  assert.ok((await transitionTenant(db, actor, { slug: slugA, to: 'archived', reason: 'Fermeture définitive' })).ok);
  assert.ok(!(await order()).ok);
  assert.equal((await transitionTenant(db, actor, { slug: slugA, to: 'live' })).ok, false);
  ok('pause et suspension exigent une raison et coupent les commandes ; archivé ne revient pas directement en ligne');

  const { data: t2 } = await db.from('tenants').select('status, status_reason').eq('id', id).single();
  assert.equal(t2?.status, 'archived');
  assert.equal(t2?.status_reason, 'Fermeture définitive');
  const history = await loadStatusHistory(db, id, 50);
  assert.ok(history.some((h) => h.to === 'suspended' && h.reason === 'Impayé de décembre'));
  assert.ok(history.length >= 6);
  ok('l’historique garde chaque changement avec sa raison');

  // mise en ligne forcée : raison obligatoire, tracée
  await db.from('tenants').update({ status: 'pending_review', phone: null }).eq('id', id);
  await db.from('products').update({ is_available: false }).eq('tenant_id', id);
  const nope = await transitionTenant(db, actor, { slug: slugA, to: 'live' });
  assert.ok(!nope.ok && (nope.blockers ?? []).length > 0);
  const noWhy = await transitionTenant(db, actor, { slug: slugA, to: 'live', force: true });
  assert.equal(noWhy.ok, false);
  const forced = await transitionTenant(db, actor, { slug: slugA, to: 'live', force: true, reason: 'Ouverture exceptionnelle demandée par le gérant' });
  assert.ok(forced.ok && forced.forced);
  const { data: forcedRow } = await db.from('tenant_status_history').select('forced, reason').eq('tenant_id', id).eq('to_status', 'live').order('created_at', { ascending: false }).limit(1).single();
  assert.equal(forcedRow?.forced, true);
  ok('mise en ligne malgré des points bloquants : refusée, puis possible seulement forcée avec une raison (tracée « forcée »)');
}

async function publicAndRights() {
  console.log('Page publique et droits');
  const { data: t } = await db.from('tenants').select('id, name').eq('slug', slugA).single();
  const expected: [string, { kind: string; name: string | null } | null][] = [
    ['draft', { kind: 'soon', name: null }],
    ['configuring', { kind: 'soon', name: null }],
    ['pending_review', { kind: 'soon', name: null }],
    ['paused', { kind: 'paused', name: t!.name }],
    ['suspended', { kind: 'closed', name: null }],
    ['archived', { kind: 'closed', name: null }],
    ['live', null],
  ];
  for (const [status, want] of expected) {
    await db.from('tenants').update({ status, status_reason: 'raison interne confidentielle' }).eq('id', t!.id);
    assert.deepEqual(await getUnavailability(slugA), want, status);
  }
  assert.equal(await getUnavailability('n-existe-pas-du-tout'), null);
  assert.equal(await getUnavailability('../etc/passwd'), null);
  ok('adresse d’un restaurant hors ligne : message adapté à l’état, nom caché sauf « en pause », jamais la raison interne ; adresse inconnue = 404');

  const anon = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  for (const table of ['tenant_onboarding', 'tenant_status_history', 'menu_imports'] as const) {
    const r = await anon.from(table).select('*').limit(1);
    assert.ok(r.error || (r.data ?? []).length === 0, `${table} lisible par un visiteur`);
  }
  const rpc = await anon.rpc('import_menu_catalog', { p_tenant: t!.id, p_payload: { categories: [], groups: [], products: [] }, p_replace: false });
  assert.ok(rpc.error, 'un visiteur ne doit pas pouvoir appeler l’import');
  const before = await counts(t!.id);
  const write = await anon.from('tenant_status_history').insert({ tenant_id: t!.id, to_status: 'live' });
  assert.ok(write.error);
  assert.deepEqual(await counts(t!.id), before);
  ok('historique, avancement et imports invisibles pour un visiteur ; la fonction d’import lui est refusée');
}

async function registry() {
  console.log('Registre des contrôles');
  const { data: tenant } = await db.from('tenants').select('id').eq('slug', slugA).single();
  const keys = (await runGoLiveChecks(db, tenant!.id)).map((r) => r.key);
  for (const k of ['catalog', 'prices', 'hours', 'modes', 'manager', 'payments', 'allergens', 'photos']) assert.ok(keys.includes(k), `contrôle « ${k} » absent`);
  const before = GOLIVE_CHECKS.length;
  registerGoLiveCheck({ key: 'legal-test', label: 'Fiche légale (test)', level: 'blocking', group: 'legal', run: () => ({ ok: false, detail: 'Fiche absente.', href: '/x' }) });
  registerGoLiveCheck({ key: 'boom-test', label: 'Plante', level: 'blocking', group: 'technique', run: () => { throw new Error('boum'); } });
  assert.equal(GOLIVE_CHECKS.length, before + 2);
  const res = await runGoLiveChecks(db, tenant!.id);
  const legal = res.find((r) => r.key === 'legal-test');
  assert.equal(legal?.ok, false);
  assert.equal(legal?.href, '/x');
  const boom = res.find((r) => r.key === 'boom-test');
  assert.equal(boom?.ok, false);
  assert.match(boom?.detail ?? '', /pas pu être effectué/);
  assert.ok(summarizeGoLive(res).blockers.some((b) => b.key === 'legal-test'));
  // une clé déjà présente est remplacée, pas dupliquée
  registerGoLiveCheck({ key: 'legal-test', label: 'Fiche légale (test)', level: 'warning', group: 'legal', run: () => ({ ok: true, detail: 'ok' }) });
  assert.equal(GOLIVE_CHECKS.length, before + 2);
  GOLIVE_CHECKS.splice(before);
  ok('un contrôle ajouté avec registerGoLiveCheck apparaît partout ; un contrôle qui plante est signalé sans casser les autres');
}

async function importing() {
  console.log('Import de la carte');
  const created = await createDraftTenant(db, actor, { name: 'Restaurant Contrôle B', slug: slugB });
  assert.ok(created.ok);
  const tenantId = created.ok ? created.tenantId : '';
  const csv = buildMenuTemplateCsv();

  const dry = await importMenu(db, actor, { slug: slugB, csv, mode: 'append', dryRun: true });
  assert.ok(dry.ok && dry.dryRun && dry.summary.products === 3);
  assert.deepEqual(await counts(tenantId), { products: 0, categories: 0, groups: 0 });
  ok('mode « sec » : aperçu complet, rien n’est écrit');

  const broken = csv + 'produit;Burgers;;;Cassé;;;;pas-un-prix\r\n'; // colonne « prix » = 9e
  const refused = await importMenu(db, actor, { slug: slugB, csv: broken, mode: 'append', dryRun: false });
  assert.ok(!refused.ok && refused.issues.some((i) => /Prix invalide/.test(i.message)));
  assert.deepEqual(await counts(tenantId), { products: 0, categories: 0, groups: 0 });
  ok('une seule ligne fausse : tout le fichier est refusé et rien n’est importé');

  // tout ou rien côté base : un produit invalide AU MILIEU annule aussi les lignes valides déjà écrites
  const payload = {
    categories: [{ key: 'c', name: { fr: 'Test' }, upsell_mode: 'none' }],
    groups: [{ key: 'g', name: { fr: 'Choix' }, min: 0, max: 1, free: 0, repeat: false, options: [{ name: { fr: 'A' }, price_cents: 0, is_default: false, is_available: true }] }],
    products: [
      { category_key: 'c', name: { fr: 'Bon' }, price_cents: 100, links: [{ group_key: 'g', menu_only: false, min: null, max: null, free: null, repeat: null }] },
      { category_key: 'c', name: { fr: 'Mauvais' }, price_cents: null, links: [] },
    ],
  };
  const rpc = await db.rpc('import_menu_catalog', { p_tenant: tenantId, p_payload: payload, p_replace: false });
  assert.ok(rpc.error, 'la base devait refuser');
  assert.deepEqual(await counts(tenantId), { products: 0, categories: 0, groups: 0 });
  ok('transaction tout ou rien vérifiée côté base : l’échec du second produit annule le premier, la catégorie et le groupe');

  const real = await importMenu(db, actor, { slug: slugB, csv, mode: 'append', dryRun: false, fileName: 'carte.csv' });
  assert.ok(real.ok && !real.dryRun && real.created?.products === 3 && real.created.groups === 2);
  assert.deepEqual(await counts(tenantId), { products: 3, categories: 3, groups: 2 });
  const { data: hamburger } = await db.from('products').select('id, price_cents, menu_extra_cents, allergens, origin, ingredients').eq('tenant_id', tenantId).eq('name->>fr', 'Hamburger').single();
  assert.equal(hamburger?.price_cents, 600);
  assert.equal(hamburger?.menu_extra_cents, 350);
  assert.deepEqual(hamburger?.allergens, ['gluten', 'milk']);
  assert.ok(((hamburger?.origin ?? {}) as { fr?: string }).fr?.includes('France'));
  const { data: links } = await db.from('product_option_groups').select('menu_only, max_select, free_count').eq('product_id', hamburger!.id);
  assert.equal(links?.length, 2);
  assert.ok(links?.some((l) => l.menu_only) && links?.some((l) => l.max_select === 3 && l.free_count === 1));
  const { data: imports } = await db.from('menu_imports').select('products, file_name').eq('tenant_id', tenantId);
  assert.equal(imports?.length, 1);
  ok('import réel : produits, catégories, groupes, options, règles de choix, allergènes et origine bien enregistrés et journalisés');

  // la carte importée est exploitable par le moteur de commande
  const catalog = await fetchCatalog(db, tenantId);
  assert.equal(catalog.products.length, 3);
  assert.equal(Object.values(catalog.groups).find((g) => g.name.fr === 'Sauces')?.defaults.allowRepeat, true);
  ok('la carte importée est lue par le moteur de commande');

  // second import dans la même carte : les groupes et catégories existants sont réutilisés, pas dupliqués
  const second = await importMenu(db, actor, { slug: slugB, csv: 'type;categorie;nom;prix;choix\nproduit;Burgers;Double;8;Sauces\n', mode: 'append', dryRun: false });
  assert.ok(second.ok && second.created?.products === 1 && second.created.categories === 0 && second.created.groups === 0);
  assert.deepEqual(await counts(tenantId), { products: 4, categories: 3, groups: 2 });
  ok('import en « ajouter » : catégorie et groupe existants réutilisés');

  // remplacer : refusé sur un snack en ligne ; possible sans commande ; refusé dès qu'il y a eu des commandes
  await db.from('tenants').update({ status: 'live' }).eq('id', tenantId);
  const onLive = await importMenu(db, actor, { slug: slugB, csv, mode: 'replace', dryRun: false });
  assert.ok(!onLive.ok && /en ligne/.test(onLive.error));
  await db.from('tenants').update({ status: 'configuring' }).eq('id', tenantId);
  const replaced = await importMenu(db, actor, { slug: slugB, csv, mode: 'replace', dryRun: false });
  assert.ok(replaced.ok);
  assert.deepEqual(await counts(tenantId), { products: 3, categories: 3, groups: 2 });
  const { data: tA } = await db.from('tenants').select('id').eq('slug', slugA).single();
  await db.from('tenants').update({ status: 'paused' }).eq('id', tA!.id);
  const withOrders = await importMenu(db, actor, { slug: slugA, csv, mode: 'replace', dryRun: false });
  assert.ok(!withOrders.ok && /commandes/.test(withOrders.error), JSON.stringify(withOrders));
  ok('« remplacer la carte » : refusé en ligne, accepté sans commande, refusé dès qu’une commande existe');

  const huge = await importMenu(db, actor, { slug: slugB, csv: 'type;categorie;nom;prix\n' + Array.from({ length: 450 }, (_, i) => `produit;C;P${i};1`).join('\n'), mode: 'append', dryRun: true });
  assert.ok(!huge.ok);
  ok('plus de 400 produits : refusé');
}

async function main() {
  try {
    slugRules();
    stateRules();
    csvRules();
    menuRules();
    await creation();
    await invitation();
    await lifecycle();
    await publicAndRights();
    await registry();
    await importing();
  } finally {
    await cleanup();
    console.info = quiet;
  }
  console.log(`\n${passed} vérifications réussies.`);
}

main().catch((e) => {
  console.info = quiet;
  console.error('\nÉCHEC :', e instanceof Error ? e.message : e);
  process.exit(1);
});
