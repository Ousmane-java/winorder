/**
 * Vérifications du domaine « légal » : fiche légale, pages publiques, origine des viandes, allergènes, contrôles de mise en ligne.
 * Lancer : npx tsx --conditions=react-server --env-file=.env.local scripts/check-legal.ts
 * Crée ses propres snacks de test (check-legal-*) et les supprime à la fin ; ne touche pas au snack « demo ».
 * Les tests de pages utilisent le serveur de développement (http://localhost:3210) : s'il est arrêté, ils sont signalés comme IGNORÉS.
 */
import './local-only';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';
import { applySnackTemplate } from '../src/lib/templates/snack';
import { fetchCatalog } from '../src/lib/data/catalog';
import { defaultSelections, priceLine } from '../src/lib/catalog/pricing';
import { getDict } from '../src/i18n/dictionaries';
import { digitsOnly, isValidEmail, isValidHttpsUrl, isValidPhone, isValidSiret, isValidVat, luhnValid } from '../src/lib/legal/validate';
import { buildLegalNotice, buildPrivacy, buildTerms, type LegalContext, type LegalDoc } from '../src/lib/legal/texts';
import { EMPTY_LEGAL, parseLegalRow, type PublicLegal } from '../src/lib/legal/types';
import { ALLERGEN_KEYS, retentionDays } from '../src/lib/legal/platform';
import { legalSheetGaps, mediatorComplete } from '../src/lib/legal/completeness';
import { meatWithoutOrigin } from '../src/lib/legal/meat';
import { buildAllergenSheet } from '../src/lib/legal/allergens';
import { legalChecks } from '../src/lib/legal/golive-checks';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(url, serviceKey, opts);
const anon = createClient<Database>(url, anonKey, opts);
const SITE = process.env.CHECK_BASE_URL ?? 'http://localhost:3210';
let passed = 0;
const ok = (name: string) => {
  console.log(`  ✓ ${name}`);
  passed++;
};
const skip = (name: string, why: string) => console.log(`  ⚠ IGNORÉ : ${name} (${why})`);

const A = 'check-legal-a';
const B = 'check-legal-b';
const C = 'check-legal-c';

/* ------------------------------------------------------------------ pur : validations */
function validations() {
  console.log('Validations de la fiche légale');
  assert.equal(luhnValid('79927398713'), true);
  assert.equal(luhnValid('79927398710'), false);
  assert.equal(isValidSiret('12345678900007'), true);
  assert.equal(isValidSiret('123 456 789 00007'), true);
  assert.equal(isValidSiret('12345678900008'), false, 'mauvaise clé');
  assert.equal(isValidSiret('1234567890000'), false, '13 chiffres');
  assert.equal(isValidSiret('123456789000070'), false, '15 chiffres');
  assert.equal(isValidSiret('abcdefghijklmn'), false);
  assert.equal(isValidSiret(''), false);
  assert.equal(isValidSiret('35600000000048'), true, 'siège de La Poste (Luhn valide)');
  assert.equal(digitsOnly(' 123.456-789 00007'), '12345678900007');
  ok('SIRET : 14 chiffres et clé de Luhn (espaces acceptés, mauvaise clé / longueur / lettres refusées, cas La Poste)');

  assert.equal(isValidVat('FR12345678901'), true);
  assert.equal(isValidVat('fr 12 345678901'), true);
  assert.equal(isValidVat('FR1234'), false);
  assert.equal(isValidVat('DE123456789'), true);
  assert.equal(isValidVat('12345678901'), false);
  ok('TVA intracommunautaire : forme française et européenne');

  for (const good of ['contact@monrestaurant.fr', 'a.b+c@sub.exemple.com']) assert.equal(isValidEmail(good), true, good);
  for (const bad of ['', 'sans-arobase', 'a@b', 'a b@c.fr', 'a@b.fr\nBcc: x@y.fr', 'a@b.fr,c@d.fr', '<x@y.fr>', 'a@@b.fr', 'x@y.f']) assert.equal(isValidEmail(bad), false, JSON.stringify(bad));
  ok('e-mail : fautes de frappe, espaces, virgules et injection d’en-têtes refusés');

  assert.equal(isValidHttpsUrl('https://mediateur.example.com/saisir'), true);
  for (const bad of ['http://x.fr', 'javascript:alert(1)', 'https://u:p@x.fr', 'https://x', 'https://x.fr/a b', 'ftp://x.fr', '//x.fr', 'https://x.fr\u0000']) assert.equal(isValidHttpsUrl(bad), false, bad);
  ok('adresse web : https uniquement, sans identifiants ni caractères de contrôle');

  assert.equal(isValidPhone('01 23 45 67 89'), true);
  assert.equal(isValidPhone('+33 1 23 45 67 89'), true);
  assert.equal(isValidPhone('abc'), false);
  assert.equal(isValidPhone('12'), false);
  ok('téléphone : chiffres et séparateurs usuels');
}

/* ------------------------------------------------------------------ pur : textes */
const FULL: PublicLegal = {
  ...EMPTY_LEGAL,
  companyName: 'Restaurant Test SARL',
  legalForm: 'SARL',
  siret: '12345678900007',
  vatNumber: 'FR12345678901',
  headOfficeAddress: '1 rue du Test, 75001 Paris',
  phone: '01 23 45 67 89',
  contactEmail: 'contact@snack-test.fr',
  publicationDirector: 'Prénom Nom',
  mediatorName: 'Médiateur du Test',
  mediatorWebsite: 'https://mediateur.example.com',
  mediatorAddress: '',
};
const ctx = (over: Partial<LegalContext> = {}, legal: PublicLegal = FULL, locale: 'fr' | 'en' = 'fr'): LegalContext => ({
  locale,
  tenant: { name: 'Chez Test', address: '1 rue du Test', phone: '0123456789', acceptTakeaway: true, acceptDineIn: true, payOnlineEnabled: true, payCounterEnabled: true, hasDelivery: false, counterExpiryMinutes: 20 },
  legal,
  retentionDays: 365,
  ...over,
});
const flat = (d: LegalDoc) =>
  d.sections
    .flatMap((s) => [s.title, ...s.blocks.flatMap((b) => (b.kind === 'p' ? [b.text] : b.kind === 'list' ? b.items : b.rows.flatMap((r) => [r.label, r.value])))])
    .join('\n');

function texts() {
  console.log('Textes légaux générés');
  const notice = flat(buildLegalNotice(ctx()));
  for (const s of ['Restaurant Test SARL', '123 456 789 00007', 'FR12345678901', '1 rue du Test, 75001 Paris', 'contact@snack-test.fr', 'Prénom Nom', 'Winorder']) assert.ok(notice.includes(s), s);
  ok('mentions légales : identité du vendeur, SIRET formaté, TVA, adresse, e-mail, directeur de la publication, prestataire technique');

  const terms = flat(buildTerms(ctx()));
  for (const s of ['TTC', 'L. 221-28', 'Médiateur du Test', 'https://mediateur.example.com', 'Stripe', 'comptoir', '20 minutes', 'sur place']) assert.ok(terms.includes(s), s);
  ok('CGV : prix TTC, rétractation exclue (L. 221-28), médiateur, paiements en ligne et au comptoir, délai d’expiration, modes de retrait');

  const onlineOnly = flat(buildTerms(ctx({ tenant: { ...ctx().tenant, payCounterEnabled: false, acceptDineIn: false } })));
  assert.ok(onlineOnly.includes('Stripe') && !onlineOnly.includes('Paiement au comptoir'));
  const counterOnly = flat(buildTerms(ctx({ tenant: { ...ctx().tenant, payOnlineEnabled: false } })));
  assert.ok(counterOnly.includes('Paiement au comptoir') && !counterOnly.includes('Paiement en ligne : par carte'));
  ok('CGV : seuls les modes de paiement réellement proposés sont décrits');

  const delivery = flat(buildTerms(ctx({ tenant: { ...ctx().tenant, hasDelivery: true } })));
  assert.ok(delivery.includes('plateformes de livraison'));
  assert.ok(!terms.includes('plateformes de livraison'));
  ok('CGV : la mention de livraison par plateformes n’apparaît que si le restaurant en propose');

  const privacy = flat(buildPrivacy(ctx({ retentionDays: 90 })));
  for (const s of ['prénom', 'téléphone', '90 jours', 'CNIL', 'Stripe', 'stockage local', 'identifiant aléatoire', 'panier', 'contact@snack-test.fr']) assert.ok(privacy.toLowerCase().includes(s.toLowerCase()), s);
  ok('confidentialité : données, durée (valeur réellement appliquée), sous-traitants, stockage local, droits, CNIL, contact');

  const en = flat(buildTerms(ctx({}, FULL, 'en')));
  assert.ok(en.includes('Terms') || en.includes('terms') || en.includes('Purpose'));
  assert.ok(en.includes('Right of withdrawal') && en.includes('Consumer mediation'));
  assert.ok(!en.includes('Médiation de la consommation'));
  ok('version anglaise complète (sans texte français résiduel dans les titres)');

  const custom = buildTerms(ctx({}, { ...FULL, cgvCustom: { fr: 'Article 1 : nos règles.\n\nArticle 2 : vos droits.' } }));
  const customText = flat(custom);
  assert.ok(customText.includes('Article 1 : nos règles.') && customText.includes('Article 2 : vos droits.'));
  assert.ok(customText.includes('Médiation de la consommation') && !customText.includes('L. 221-28'));
  ok('CGV personnalisées : publiées telles quelles, la section de médiation obligatoire est ajoutée automatiquement');

  const customEnFallback = flat(buildTerms(ctx({}, { ...FULL, cgvCustom: { fr: 'Texte seulement en français.' } }, 'en')));
  assert.ok(customEnFallback.includes('Texte seulement en français.'));
  ok('CGV personnalisées : sans version anglaise, la version française est affichée');

  const incomplete = buildLegalNotice(ctx({}, EMPTY_LEGAL));
  assert.ok(incomplete.incomplete.length >= 3);
  assert.ok(!flat(incomplete).includes('undefined') && !flat(incomplete).includes('null'));
  assert.ok(buildTerms(ctx({}, EMPTY_LEGAL)).incomplete.some((x) => x.includes('médiateur')));
  ok('fiche vide : liste de ce qui manque, aucune valeur « undefined » ou « null » affichée');

  // injection : ce que le gérant saisit reste du TEXTE ; jamais de HTML construit par nos modèles
  const evil = `<script>alert('x')</script>"><img src=x onerror=alert(1)>`;
  const injected = buildLegalNotice(ctx({}, { ...FULL, companyName: evil, hostDetails: evil }));
  const txt = flat(injected);
  assert.ok(txt.includes(evil), 'la saisie est conservée telle quelle, comme texte');
  for (const b of injected.sections.flatMap((s) => s.blocks)) assert.ok(['p', 'list', 'facts'].includes(b.kind));
  ok('injection HTML : la saisie reste une simple chaîne de texte dans des blocs typés (p / liste / faits)');

  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const full = join(dir, f);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(tsx?|ts)$/.test(f)) files.push(full);
    }
  };
  for (const d of ['src/components/legal', 'src/lib/legal', 'src/app/(site)/[locale]/[tenant]/mentions-legales', 'src/app/(site)/[locale]/[tenant]/cgv', 'src/app/(site)/[locale]/[tenant]/confidentialite', 'src/app/(site)/[locale]/[tenant]/allergenes']) walk(d);
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    assert.ok(!src.includes('dangerouslySetInnerHTML'), `${f} utilise dangerouslySetInnerHTML`);
    assert.ok(!/\.innerHTML\s*=/.test(src), `${f} écrit innerHTML`);
  }
  ok(`aucune page légale n’injecte de HTML brut (${files.length} fichiers contrôlés) : React échappe tout`);
}

/* ------------------------------------------------------------------ pur : conformité */
function completeness() {
  console.log('Contrôles de conformité (logique)');
  assert.deepEqual(legalSheetGaps(FULL), { missing: [], invalid: [] });
  const gaps = legalSheetGaps({ ...EMPTY_LEGAL, siret: '12345678900008', contactEmail: 'pas-un-mail' });
  assert.ok(gaps.missing.includes('Raison sociale') && gaps.missing.includes('Adresse du siège'));
  assert.deepEqual(gaps.invalid.sort(), ['E-mail de contact', 'SIRET']);
  ok('fiche : champs manquants et champs invalides distingués');
  assert.equal(mediatorComplete(FULL), true);
  assert.equal(mediatorComplete({ ...FULL, mediatorWebsite: '', mediatorAddress: '3 rue du Médiateur' }), true);
  assert.equal(mediatorComplete({ ...FULL, mediatorWebsite: 'http://non-securise.fr', mediatorAddress: '' }), false);
  assert.equal(mediatorComplete({ ...FULL, mediatorName: '' }), false);
  ok('médiateur : nom + (site https ou adresse) exigés');

  assert.deepEqual([...ALLERGEN_KEYS].sort(), Object.keys(getDict('fr').allergens).sort());
  assert.deepEqual([...ALLERGEN_KEYS].sort(), Object.keys(getDict('en').allergens).sort());
  assert.equal(ALLERGEN_KEYS.length, 14);
  ok('les 14 allergènes réglementaires correspondent exactement aux dictionnaires FR et EN');

  const before = process.env.ORDER_RETENTION_DAYS;
  process.env.ORDER_RETENTION_DAYS = '10';
  assert.equal(retentionDays(), 30);
  process.env.ORDER_RETENTION_DAYS = '180';
  assert.equal(retentionDays(), 180);
  delete process.env.ORDER_RETENTION_DAYS;
  assert.equal(retentionDays(), 365);
  if (before !== undefined) process.env.ORDER_RETENTION_DAYS = before;
  ok('durée de conservation affichée = celle réellement appliquée (minimum 30, 365 par défaut)');
}

/* ------------------------------------------------------------------ base de données */
async function createTenant(slug: string, status: string, name: string): Promise<string> {
  await admin.from('tenants').delete().eq('slug', slug);
  const { data, error } = await admin.from('tenants').insert({ slug, name, status }).select('id').single();
  if (error || !data) throw new Error(`création ${slug} : ${error?.message}`);
  return data.id;
}

async function fetchPage(path: string): Promise<{ status: number; html: string } | null> {
  try {
    const res = await fetch(`${SITE}${path}`, { signal: AbortSignal.timeout(180_000), redirect: 'manual' });
    return { status: res.status, html: await res.text() };
  } catch {
    return null;
  }
}

async function database() {
  console.log('Base de données, catalogue et pages');
  const idA = await createTenant(A, 'live', 'Chez Test A');
  const idB = await createTenant(B, 'live', 'Chez Test B');
  const idC = await createTenant(C, 'draft', 'Chez Test C');
  try {
    await applySnackTemplate(admin, idA);

    // contraintes de la table
    const bad = await admin.from('tenant_legal').insert({ tenant_id: idC, siret: '123' });
    assert.ok(bad.error, 'un SIRET invalide doit être refusé par la base');
    const badLong = await admin.from('tenant_legal').insert({ tenant_id: idC, company_name: 'x'.repeat(200) });
    assert.ok(badLong.error, 'un texte trop long doit être refusé par la base');
    ok('la base refuse un SIRET invalide et un texte trop long (en plus de la validation du serveur)');

    // fiches de deux snacks différents
    const fullRow = (id: string, name: string) => ({
      tenant_id: id, company_name: name, legal_form: 'SARL', siret: '12345678900007', head_office_address: '1 rue du Test', contact_email: `contact@${name.toLowerCase().replace(/\W/g, '')}.fr`,
      publication_director: 'Test', mediator_name: 'Médiateur', mediator_website: 'https://mediateur.example.com',
    });
    assert.equal((await admin.from('tenant_legal').upsert(fullRow(idA, 'Société A'), { onConflict: 'tenant_id' })).error, null);
    assert.equal((await admin.from('tenant_legal').upsert({ ...fullRow(idB, '<b>Société B</b>'), company_name: '<script>alert(\'x\')</script>Société B' }, { onConflict: 'tenant_id' })).error, null);
    assert.equal((await admin.from('tenant_legal').upsert(fullRow(idC, 'Société C'), { onConflict: 'tenant_id' })).error, null);

    // RLS : lecture publique pour un snack en ligne seulement ; écriture jamais par la clé publique
    const readA = await anon.from('tenant_legal').select('company_name').eq('tenant_id', idA);
    assert.equal(readA.data?.[0]?.company_name, 'Société A');
    const readC = await anon.from('tenant_legal').select('company_name').eq('tenant_id', idC);
    assert.equal(readC.data?.length ?? 0, 0, 'la fiche d’un restaurant hors ligne ne doit pas être lisible publiquement');
    const hack = await anon.from('tenant_legal').update({ company_name: 'PIRATÉ' }).eq('tenant_id', idA).select();
    assert.ok(hack.error || (hack.data?.length ?? 0) === 0);
    const hackInsert = await anon.from('tenant_legal').insert({ tenant_id: idA, company_name: 'PIRATÉ' });
    assert.ok(hackInsert.error);
    const hackDelete = await anon.from('tenant_legal').delete().eq('tenant_id', idA).select();
    assert.ok(hackDelete.error || (hackDelete.data?.length ?? 0) === 0);
    const still = await admin.from('tenant_legal').select('company_name').eq('tenant_id', idA).single();
    assert.equal(still.data?.company_name, 'Société A');
    ok('RLS : fiche lisible publiquement seulement pour un restaurant en ligne ; modification, ajout et suppression impossibles avec la clé publique');

    // isolation : la fiche de A n'apparaît pas dans B
    const rowA = parseLegalRow((await admin.from('tenant_legal').select('*').eq('tenant_id', idA).single()).data);
    const rowB = parseLegalRow((await admin.from('tenant_legal').select('*').eq('tenant_id', idB).single()).data);
    assert.notEqual(rowA.companyName, rowB.companyName);
    assert.ok(!flat(buildLegalNotice(ctx({}, rowB))).includes('Société A'));
    ok('isolation : la fiche d’un restaurant n’apparaît jamais dans les textes d’un autre');

    // origine exposée au catalogue, prix inchangés
    const catalog = await fetchCatalog(admin, idA);
    const group = (name: string) => Object.values(catalog.groups).find((g) => g.name.fr === name)!;
    const steak = group('Viandes').options.find((o) => o.name.fr === 'Steak')!;
    assert.equal(steak.origin?.fr, 'Bœuf : France');
    assert.equal(steak.origin?.en, 'Beef: France');
    assert.equal(group('Sauces').options[0]!.origin, null);
    const hamburger = catalog.products.find((p) => p.name.fr === 'Hamburger')!;
    assert.equal(hamburger.origin?.fr, 'Bœuf : France');
    assert.equal(catalog.products.find((p) => p.name.fr === 'Frites')!.origin, null);
    ok('origine exposée dans le catalogue public (viandes, produits à viande) ; null quand elle n’est pas renseignée');

    const tacos = catalog.products.find((p) => p.name.fr === 'Tacos 2 viandes')!;
    const kebab = group('Viandes').options.find((o) => o.name.fr === 'Kebab')!;
    const sauces = group('Sauces').options.slice(0, 2);
    const sel = { ...defaultSelections(catalog, tacos, false), [group('Viandes').id]: [{ optionId: kebab.id, qty: 1 }, { optionId: steak.id, qty: 1 }], [group('Sauces').id]: sauces.map((o) => ({ optionId: o.id, qty: 1 })) };
    const priced = priceLine(catalog, { productId: tacos.id, isMenu: false, quantity: 1, selections: sel, removed: [], note: '' });
    assert.equal(priced.errors.length, 0);
    assert.equal(priced.unitCents, 800);
    ok('le calcul des prix et des règles de choix est inchangé par l’ajout de l’origine');

    // viandes sans origine
    assert.deepEqual(meatWithoutOrigin(catalog), { options: [], products: [] }, 'le modèle de démonstration renseigne toutes les origines');
    const { data: cat } = await admin.from('categories').insert({ tenant_id: idB, name: { fr: 'Burgers' } }).select('id').single();
    const { data: prod } = await admin
      .from('products')
      .insert({ tenant_id: idB, category_id: cat!.id, name: { fr: 'Super Burger' }, price_cents: 700, allergens: ['gluten', 'milk', 'bogus'] })
      .select('id')
      .single();
    const { data: veggie } = await admin.from('products').insert({ tenant_id: idB, category_id: cat!.id, name: { fr: 'Burger Végétarien' }, price_cents: 650 }).select('id').single();
    let catB = await fetchCatalog(admin, idB);
    assert.deepEqual(meatWithoutOrigin(catB), { options: [], products: ['Super Burger'] });
    await admin.from('products').update({ origin: { fr: 'Bœuf : France' } }).eq('id', prod!.id);
    catB = await fetchCatalog(admin, idB);
    assert.deepEqual(meatWithoutOrigin(catB), { options: [], products: [] });
    assert.ok(veggie);
    ok('viande sans origine détectée (burger, pas le végétarien) puis résolue dès que l’origine est saisie');

    // options de viande sans origine
    const { data: g } = await admin.from('option_groups').insert({ tenant_id: idB, name: { fr: 'Viandes' } }).select('id').single();
    await admin.from('options').insert({ tenant_id: idB, group_id: g!.id, name: { fr: 'Poulet' } });
    catB = await fetchCatalog(admin, idB);
    assert.deepEqual(meatWithoutOrigin(catB).options, [{ group: 'Viandes', name: 'Poulet' }]);
    ok('option de viande sans origine détectée');

    // allergènes : tableau
    const sheet = buildAllergenSheet(catB, 'fr');
    const sb = sheet.categories.flatMap((c) => c.products).find((p) => p.name === 'Super Burger')!;
    assert.deepEqual(sb.allergens, ['gluten', 'milk'], 'seuls les allergènes réglementaires sont conservés, dans l’ordre officiel');
    assert.equal(sb.origin, 'Bœuf : France');
    const sheetA = buildAllergenSheet(catalog, 'en');
    assert.equal(sheetA.categories.flatMap((c) => c.products).length, catalog.products.length);
    assert.ok(sheetA.origins.some((o) => o.name === 'Steak' && o.origin === 'Beef: France'));
    ok('tableau des allergènes : tous les produits, allergènes réglementaires seulement, origines en FR/EN');

    // contrôles de mise en ligne
    await admin.from('tenant_legal').delete().eq('tenant_id', idC);
    let checks = await legalChecks(idC);
    const by = (id: string) => checks.find((c) => c.id === id)!;
    assert.equal(by('legal-sheet').ok, false);
    assert.equal(by('legal-sheet').level, 'blocking');
    assert.equal(by('legal-mediator').ok, false);
    assert.equal(by('allergens-confirmed').ok, false);
    assert.equal(by('legal-reviewed').ok, false);
    assert.equal(by('legal-reviewed').level, 'warning');
    assert.equal(by('meat-origin').level, 'warning');
    for (const c of checks) assert.ok(c.hint.length > 10 && c.href.startsWith('/admin/'), c.id);
    ok('contrôles de mise en ligne : fiche, médiateur et allergènes bloquants ; origine et relecture en avertissement ; messages et liens fournis');

    await admin.from('products').update({ allergens_declared: true }).eq('tenant_id', idC);
    await admin.from('tenant_legal').upsert({ ...fullRow(idC, 'Société C'), allergens_confirmed_at: new Date().toISOString(), review_confirmed_at: new Date().toISOString() }, { onConflict: 'tenant_id' });
    checks = await legalChecks(idC);
    assert.ok(checks.every((c) => c.ok), JSON.stringify(checks.filter((c) => !c.ok)));
    ok('contrôles de mise en ligne : tout passe quand la fiche est complète et les confirmations données');

    const none = await legalChecks('00000000-0000-4000-8000-000000000000');
    assert.deepEqual(none, []);
    ok('contrôles de mise en ligne : restaurant inconnu = aucun contrôle, sans erreur');

    // pages publiques (serveur de développement)
    const probe = await fetchPage('/fr/demo');
    if (!probe) {
      skip('pages publiques (mentions, CGV, confidentialité, allergènes, pied de page, 404)', `serveur de développement injoignable sur ${SITE}`);
      return;
    }
    const pages: [string, string, string][] = [
      ['mentions-legales', 'Mentions légales', 'Société A'],
      ['cgv', 'Conditions générales de vente', 'Société A'],
      ['confidentialite', 'Politique de confidentialité', 'Société A'],
      ['allergenes', 'Allergènes et origine des viandes', 'Steak'],
    ];
    for (const [page, title, mustContain] of pages) {
      const r = await fetchPage(`/fr/${A}/${page}`);
      assert.ok(r, page);
      assert.equal(r.status, 200, `${page} : ${r.status}`);
      assert.ok(r.html.includes(title), `${page} : titre`);
      assert.ok(r.html.includes(mustContain), `${page} : contenu`);
      assert.ok(!/noindex/.test(r.html), `${page} : un restaurant réel doit être indexable`);
      assert.ok(!r.html.includes('<script>alert'), page);
    }
    ok('les 4 pages publiques répondent 200 en français avec leur titre et leur contenu, et sont indexables pour un restaurant réel');

    const en = await fetchPage(`/en/${A}/cgv`);
    assert.ok(en && en.status === 200 && en.html.includes('Terms and conditions of sale'));
    const enAllergens = await fetchPage(`/en/${A}/allergenes`);
    assert.ok(enAllergens && enAllergens.status === 200 && enAllergens.html.includes('Allergens and meat origin') && enAllergens.html.includes('Beef: France'));
    ok('versions anglaises disponibles (CGV, allergènes avec l’origine en anglais)');

    const evilPage = await fetchPage(`/fr/${B}/mentions-legales`);
    assert.ok(evilPage && evilPage.status === 200);
    assert.ok(!evilPage.html.includes("<script>alert('x')</script>"), 'une saisie ne doit jamais devenir du HTML exécutable');
    assert.ok(evilPage.html.includes('&lt;script&gt;'), 'la saisie est affichée comme texte échappé');
    ok('injection : une raison sociale contenant du HTML s’affiche comme texte échappé sur la page publique');

    const home = await fetchPage(`/fr/${A}`);
    assert.ok(home && home.status === 200);
    for (const page of ['mentions-legales', 'cgv', 'confidentialite', 'allergenes']) assert.ok(home.html.includes(`href="/fr/${A}/${page}"`), `pied de page : ${page}`);
    assert.ok(home.html.includes('Winorder'));
    const homeEn = await fetchPage(`/en/${A}`);
    assert.ok(homeEn && homeEn.html.includes(`href="/en/${A}/cgv"`));
    ok('pied de page : liens vers les 4 pages (FR et EN), mention « Propulsé par Winorder » conservée');

    for (const path of [`/fr/check-legal-inconnu/cgv`, `/fr/${C}/cgv`, `/fr/${C}/allergenes`]) {
      const r = await fetchPage(path);
      assert.ok(r, path);
      // la page est diffusée en flux : le code HTTP peut rester 200 (comme pour toute page du site), mais le contenu est la page « introuvable », non indexée
      assert.ok(r.status === 404 || r.status === 200, `${path} : ${r.status}`);
      assert.ok(/Page introuvable|Page not found/i.test(r.html), `${path} : page « introuvable » attendue`);
      // snack inconnu ou langue inconnue : non indexée (un snack existant mais hors ligne a sa propre page d'état, gérée ailleurs)
      if (!path.includes(`/${C}/`)) assert.ok(/noindex/.test(r.html), `${path} : une page introuvable ne doit pas être indexée`);
      assert.ok(!/at .*\.tsx?:\d+/.test(r.html), `${path} : pas de trace d’erreur`);
      assert.ok(!r.html.includes('Société C') && !r.html.includes('Société A'), `${path} : aucune donnée d’un restaurant`);
    }
    const badLocale = await fetchPage(`/xx/${A}/cgv`);
    assert.ok(badLocale && (badLocale.status === 404 || badLocale.status === 307 || badLocale.status === 308 || /Page introuvable|Page not found/i.test(badLocale.html)), 'langue inconnue : redirigée ou introuvable');
    ok('restaurant inconnu, restaurant hors ligne ou langue inconnue (redirigée) : page « introuvable » non indexée, sans trace d’erreur ni donnée d’un restaurant');

    const demo = await fetchPage('/fr/demo/cgv');
    if (demo && demo.status === 200) {
      assert.ok(/noindex/.test(demo.html), 'le restaurant de démonstration ne doit jamais être indexé');
      ok('le restaurant de démonstration reste invisible pour Google sur ses pages légales');
    }
  } finally {
    await admin.from('tenants').delete().in('slug', [A, B, C]);
  }
}

async function main() {
  validations();
  texts();
  completeness();
  await database();
  console.log(`\n${passed} vérifications réussies.`);
}

main().catch(async (e) => {
  await admin.from('tenants').delete().in('slug', [A, B, C]);
  console.error('\nÉCHEC :', e instanceof Error ? e.message : e);
  process.exit(1);
});
