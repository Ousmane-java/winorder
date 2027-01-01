/**
 * Vérifications des domaines (base LOCALE) : normalisation, liste blanche d'hôtes, routage du proxy, DNS, hébergeur, Apple Pay,
 * unicité et confidentialité en base, vérification de bout en bout, Centre de connexion.
 * Lancer : npx tsx --conditions=react-server --env-file=.env.local scripts/check-domaines.ts
 * Les données créées ici sont toutes supprimées à la fin (même en cas d'échec).
 */
import './local-only';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';
import { getDomainConfig, platformDomains } from '../src/lib/domains/config';
import { checkDomainDns, verifyHost, verifyValue, type DnsResolver } from '../src/lib/domains/dns';
import { getEmailStatus } from '../src/lib/domains/email-status';
import { hostnameFromHeader, requestHostname, resolveHost, type HostLookup, type LookupHit } from '../src/lib/domains/host';
import { hostingAdd, hostingConfig, hostingRemove, hostingStatus } from '../src/lib/domains/hosting';
import { dnsInstructions } from '../src/lib/domains/instructions';
import { createHostLookup, invalidateHostCache } from '../src/lib/domains/lookup';
import { isApexDomain, normalizeDomain, relativeName, zoneOf } from '../src/lib/domains/normalize';
import { siteBasePath } from '../src/lib/domains/paths';
import { APPLE_PAY_PATH, APPLE_PAY_ROUTE, routeTenantRequest } from '../src/lib/domains/routing';
import { registerApplePayDomain } from '../src/lib/domains/applepay';
import { verifyDomainRow, CHECK_THROTTLE_MS } from '../src/lib/domains/verify';
import { loadConnections } from '../src/lib/domains/connections';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(url, serviceKey, opts);
const anon = createClient<Database>(url, anonKey, opts);

let passed = 0;
const ok = (name: string) => {
  console.log(`  ✓ ${name}`);
  passed++;
};

/** Environnement de production simulé (la plateforme est winorder.app). */
const prodEnv = { NODE_ENV: 'production', NEXT_PUBLIC_SITE_URL: 'https://winorder.app', PLATFORM_ROOT_DOMAIN: 'winorder.app' } as Record<string, string>;
const prod = getDomainConfig(prodEnv);
const dev = getDomainConfig({ NODE_ENV: 'development', NEXT_PUBLIC_SITE_URL: 'http://localhost:3210' });

const hit = (slug: string, kind: 'generic' | 'custom' = 'custom'): LookupHit => ({ slug, kind, status: 'live', defaultLocale: 'fr' });

function normalisation() {
  console.log('Normalisation des domaines');
  const platform = platformDomains(prod);
  const good = (input: string, expected: string) => {
    const r = normalizeDomain(input, { platformDomains: platform });
    assert.ok(r.ok, `${input} devrait être accepté : ${r.ok ? '' : r.message}`);
    assert.equal(r.domain, expected, input);
  };
  good('commande.monrestaurant.fr', 'commande.monrestaurant.fr');
  good('  HTTPS://Commande.MonRestaurant.fr:443/menu?x=1#haut  ', 'commande.monrestaurant.fr');
  good('commande.monrestaurant.fr.', 'commande.monrestaurant.fr');
  good('user:pass@www.monrestaurant.fr', 'www.monrestaurant.fr');
  good('café-du-coin.fr', 'xn--caf-du-coin-dbb.fr');
  good('monrestaurant.co.uk', 'monrestaurant.co.uk');
  ok('adresses collées avec protocole, majuscules, port, chemin, identifiants ou accents : ramenées à la forme normalisée');

  const bad = (input: string, reason: string) => {
    const r = normalizeDomain(input, { platformDomains: platform });
    assert.equal(r.ok, false, `${input} devrait être refusé`);
    if (!r.ok) {
      assert.equal(r.reason, reason, `${input} : ${r.reason}`);
      assert.ok(r.message.length > 10);
    }
  };
  bad('', 'empty');
  bad('   ', 'empty');
  bad('*.monrestaurant.fr', 'wildcard');
  bad('monrestaurant', 'invalid');
  bad('mon restaurant.fr', 'invalid');
  bad('mon_snack.fr', 'invalid');
  bad('-snack.fr', 'invalid');
  bad('snack.f1', 'invalid');
  bad('snack.123', 'invalid');
  bad('192.168.1.10', 'ip');
  bad('http://10.0.0.1:3000/', 'ip');
  bad('[::1]', 'ip');
  bad('localhost', 'local');
  bad('snack.localhost', 'local');
  bad('snack.local', 'local');
  bad('serveur.internal', 'local');
  bad('snack.test', 'local');
  bad('winorder.app', 'platform');
  bad('demo.winorder.app', 'platform');
  bad('app.winorder.app', 'platform');
  bad('mon-snack.vercel.app', 'platform');
  bad('abc.supabase.co', 'platform');
  bad(`${'a'.repeat(64)}.fr`, 'invalid');
  bad(`${'a'.repeat(60)}.${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(60)}.${'e'.repeat(20)}.fr`, 'too_long');
  ok('refus avec un message clair : vide, générique, IP, adresses internes, domaines de la plateforme et de ses services, noms invalides ou trop longs');

  assert.equal(isApexDomain('monrestaurant.fr'), true);
  assert.equal(isApexDomain('commande.monrestaurant.fr'), false);
  assert.equal(isApexDomain('monrestaurant.co.uk'), true);
  assert.equal(isApexDomain('commande.monrestaurant.co.uk'), false);
  assert.equal(zoneOf('commande.monrestaurant.fr'), 'monrestaurant.fr');
  assert.equal(zoneOf('a.b.monrestaurant.fr'), 'monrestaurant.fr');
  assert.equal(zoneOf('commande.monrestaurant.co.uk'), 'monrestaurant.co.uk');
  assert.equal(relativeName('commande.monrestaurant.fr', 'monrestaurant.fr'), 'commande');
  assert.equal(relativeName('monrestaurant.fr', 'monrestaurant.fr'), '@');
  assert.equal(relativeName('_winorder-verify.commande.monrestaurant.fr', 'monrestaurant.fr'), '_winorder-verify.commande');
  ok('domaine nu / sous-domaine, zone DNS et noms relatifs (y compris .co.uk)');
}

function configuration() {
  console.log('Configuration et nom d’hôte');
  assert.ok(prod.platformHosts.has('winorder.app') && prod.platformHosts.has('www.winorder.app') && prod.platformHosts.has('app.winorder.app'));
  assert.equal(prod.siteOrigin, 'https://winorder.app');
  assert.equal(prod.dev, false);
  assert.equal(prod.platformHosts.has('localhost'), false);
  assert.equal(dev.platformHosts.has('localhost'), true);
  const withVercel = getDomainConfig({ ...prodEnv, PLATFORM_HOSTS: 'extra.example.org', VERCEL_URL: 'winorder-abc.vercel.app', VERCEL_BRANCH_URL: 'winorder-git-x.vercel.app' });
  assert.ok(withVercel.platformHosts.has('extra.example.org') && withVercel.platformHosts.has('winorder-abc.vercel.app') && withVercel.platformHosts.has('winorder-git-x.vercel.app'));
  assert.deepEqual(prod.cnameTargets, ['cname.vercel-dns.com']);
  assert.deepEqual(prod.apexIps, ['76.76.21.21']);
  assert.deepEqual(getDomainConfig({ ...prodEnv, PLATFORM_CNAME_TARGETS: 'a.example.net', PLATFORM_APEX_IPS: '1.2.3.4,5.6.7.8' }).apexIps, ['1.2.3.4', '5.6.7.8']);
  ok('noms de la plateforme issus de la configuration (jamais de localhost en production), cibles DNS par défaut et personnalisables');

  assert.equal(hostnameFromHeader('Monrestaurant.fr:3210'), 'monrestaurant.fr');
  assert.equal(hostnameFromHeader('monrestaurant.fr.'), 'monrestaurant.fr');
  assert.equal(hostnameFromHeader('[::1]:3210'), '[::1]');
  for (const weird of ['a.fr/evil', 'a b.fr', 'user@evil.fr', 'a.fr?x=1', '', 'a:b:c', 'é.fr']) assert.equal(hostnameFromHeader(weird), null, weird);
  ok('en-tête Host : normalisé, et refusé s’il contient un chemin, des espaces ou des identifiants');

  const h = (map: Record<string, string>) => ({ get: (n: string) => map[n.toLowerCase()] ?? null });
  assert.equal(requestHostname(h({ host: 'monrestaurant.fr', 'x-forwarded-host': 'evil.fr' }), prod), 'monrestaurant.fr');
  const trusting = getDomainConfig({ ...prodEnv, TRUST_FORWARDED_HOST: '1' });
  assert.equal(requestHostname(h({ host: 'internal.local', 'x-forwarded-host': 'monrestaurant.fr' }), trusting), 'monrestaurant.fr');
  ok('x-forwarded-host ignoré par défaut ; lu seulement si la configuration l’autorise');
}

async function resolution() {
  console.log('Résolution hôte → restaurant (liste blanche)');
  const calls: string[] = [];
  const lookup: HostLookup = async (host, root) => {
    calls.push(`${host}|${root}`);
    if (host === 'commande.monrestaurant.fr') return hit('monrestaurant');
    if (host === 'demo.winorder.app') return hit('demo', 'generic');
    if (host === 'boom.fr') throw new Error('base injoignable');
    return null;
  };

  assert.deepEqual(await resolveHost('winorder.app', prod, lookup), { kind: 'platform' });
  assert.deepEqual(await resolveHost('app.winorder.app', prod, lookup), { kind: 'platform' });
  assert.equal(calls.length, 0, 'la plateforme ne fait aucune recherche en base');
  const t = await resolveHost('commande.monrestaurant.fr', prod, lookup);
  assert.deepEqual(t, { kind: 'tenant', slug: 'monrestaurant', source: 'custom', domain: 'commande.monrestaurant.fr', status: 'live', defaultLocale: 'fr' });
  const g = await resolveHost('demo.winorder.app', prod, lookup);
  assert.equal(g.kind === 'tenant' && g.source, 'generic');
  assert.deepEqual(calls.slice(-1), ['demo.winorder.app|winorder.app']);
  ok('plateforme reconnue sans base ; domaine personnalisé et adresse automatique résolus vers le bon restaurant');

  for (const h of ['www.winorder.app', 'admin.winorder.app', 'console.winorder.app', 'checkout.winorder.app', 'a.b.winorder.app', 'x.winorder.app', '-ab.winorder.app']) {
    const r = await resolveHost(h, prod, lookup);
    assert.ok(r.kind === 'unknown' || r.kind === 'platform', `${h} ne doit jamais désigner un restaurant`);
  }
  assert.equal((await resolveHost('admin.winorder.app', prod, lookup)).kind, 'unknown');
  ok('sous-domaines réservés, à plusieurs niveaux ou invalides : jamais un restaurant');

  assert.deepEqual(await resolveHost('evil.example.com', prod, lookup), { kind: 'unknown' });
  assert.deepEqual(await resolveHost(null, prod, lookup), { kind: 'unknown' });
  assert.deepEqual(await resolveHost('192.168.1.20', prod, lookup), { kind: 'unknown' }, 'en production une adresse réseau inconnue est refusée');
  assert.deepEqual(await resolveHost('boom.fr', prod, lookup), { kind: 'error' });
  ok('hôte inconnu → refusé ; base injoignable → erreur (jamais « plateforme » par défaut)');

  assert.deepEqual(await resolveHost('localhost', dev, lookup), { kind: 'platform' });
  assert.deepEqual(await resolveHost('192.168.1.20', dev, lookup), { kind: 'platform' });
  const d = await resolveHost('demo.localhost', getDomainConfig({ NODE_ENV: 'development', NEXT_PUBLIC_SITE_URL: 'http://localhost:3210' }), async (host, root) => (host === 'demo.localhost' && root === 'localhost' ? hit('demo', 'generic') : null));
  assert.equal(d.kind, 'tenant');
  assert.equal((await resolveHost('demo.localhost', prod, async () => null)).kind, 'unknown', '*.localhost n’est jamais un restaurant en production');
  ok('développement : localhost, réseau local et <restaurant>.localhost ; ces facilités n’existent pas en production');
}

function routage() {
  console.log('Routage sur le domaine d’un restaurant');
  const base = { slug: 'monrestaurant', tenantDefaultLocale: 'fr' as const, platformOrigin: 'https://winorder.app' };
  const r = (pathname: string, extra: Partial<Parameters<typeof routeTenantRequest>[0]> = {}) => routeTenantRequest({ pathname, search: '', ...base, ...extra });

  assert.deepEqual(r('/'), { type: 'redirect', location: '/fr', status: 307 });
  assert.deepEqual(r('/', { search: '?table=4' }), { type: 'redirect', location: '/fr?table=4', status: 307 });
  assert.deepEqual(r('/', { cookieLocale: 'en' }), { type: 'redirect', location: '/en', status: 307 });
  assert.deepEqual(r('/', { tenantDefaultLocale: 'en' }), { type: 'redirect', location: '/en', status: 307 });
  assert.deepEqual(r('/', { cookieLocale: 'xx' }), { type: 'redirect', location: '/fr', status: 307 });
  assert.deepEqual(r('/fr'), { type: 'rewrite', pathname: '/fr/monrestaurant' });
  assert.deepEqual(r('/en/'), { type: 'rewrite', pathname: '/en/monrestaurant' });
  assert.deepEqual(r('/fr/checkout'), { type: 'rewrite', pathname: '/fr/monrestaurant/checkout' });
  assert.deepEqual(r('/en/order/abc-123'), { type: 'rewrite', pathname: '/en/monrestaurant/order/abc-123' });
  assert.deepEqual(r('/checkout'), { type: 'redirect', location: '/fr/checkout', status: 307 });
  ok('/ → /fr (ou /en) ; /fr, /fr/checkout, /fr/order/<jeton> réécrits vers le restaurant sans changer l’adresse visible ; /checkout complété par la langue');

  assert.deepEqual(r('/fr/monrestaurant'), { type: 'redirect', location: '/fr', status: 308 });
  assert.deepEqual(r('/fr/monrestaurant/checkout'), { type: 'redirect', location: '/fr/checkout', status: 308 });
  assert.deepEqual(r('/fr/monrestaurant/order/x'), { type: 'redirect', location: '/fr/order/x', status: 308 });
  assert.deepEqual(r('/en/monrestaurant', { search: '?a=1' }), { type: 'redirect', location: '/en?a=1', status: 308 });
  // un snack qui s'appelle « order » : /fr/order/<jeton> reste le suivi de commande, pas l'ancienne forme
  assert.deepEqual(r('/fr/order/x', { slug: 'order' }), { type: 'rewrite', pathname: '/fr/order/order/x' });
  ok('ancienne forme /fr/<restaurant>/… ramenée à l’adresse courte (308) ; pas de confusion si le restaurant s’appelle « order »');

  // un domaine n'affiche JAMAIS un autre snack : l'identifiant du snack vient du domaine, jamais de l'adresse
  assert.deepEqual(r('/fr/autresnack'), { type: 'rewrite', pathname: '/fr/monrestaurant/autresnack' });
  assert.deepEqual(r('/fr/autresnack/checkout'), { type: 'rewrite', pathname: '/fr/monrestaurant/autresnack/checkout' });
  ok('impossible d’atteindre un autre restaurant depuis un domaine (l’adresse demandée devient une page inexistante de CE restaurant)');

  for (const area of ['admin', 'admin/demo/orders', 'console', 'console/payments', 'login', 'auth/callback', 'service/demo', 'account', 'support/demo']) {
    const d = r(`/${area}`, { search: '?x=1' });
    assert.deepEqual(d, { type: 'platform-redirect', url: `https://winorder.app/${area}?x=1` }, area);
  }
  assert.deepEqual(r('/admin', { platformOrigin: null }), { type: 'not-found' }, 'sans adresse de plateforme connue : 404, jamais une redirection devinée');
  ok('admin, console, connexion, service, compte, support : jamais servis ici, renvoi vers la plateforme (adresse lue dans la configuration)');

  // pas de redirection ouverte
  for (const evil of ['//evil.com', '//evil.com/x', '/evil.com', '/%2F%2Fevil.com', '/https://evil.com', '/\\evil.com']) {
    const d = r(evil);
    if (d.type === 'redirect') assert.ok(d.location.startsWith('/') && !d.location.startsWith('//'), `${evil} → ${d.location}`);
    if (d.type === 'platform-redirect') assert.ok(d.url.startsWith('https://winorder.app/'));
    assert.notEqual(d.type, 'next');
  }
  assert.equal(r('/..%2fadmin').type, 'not-found', 'toute adresse contenant « .. » est refusée');
  assert.equal(r('/fr/../admin').type, 'not-found');
  ok('aucune redirection ouverte : toute adresse de redirection est reconstruite segment par segment');

  assert.deepEqual(r('/api/orders/abc'), { type: 'next' });
  assert.deepEqual(r('/api/service/monrestaurant'), { type: 'next' });
  assert.deepEqual(r('/api/stripe/webhook'), { type: 'not-found' });
  assert.deepEqual(r('/api/cron/daily'), { type: 'not-found' });
  assert.deepEqual(r('/api/domains/anything'), { type: 'not-found' });
  assert.deepEqual(r(APPLE_PAY_PATH), { type: 'rewrite', pathname: APPLE_PAY_ROUTE });
  assert.deepEqual(r('/.well-known/security.txt'), { type: 'not-found' });
  ok('API : seules les routes utiles à un site de restaurant (suivi, état du service) ; webhook, cron et gestion des domaines refusés ; fichier Apple Pay servi');

  // liens internes : forme courte sur le domaine, forme complète sur la plateforme
  assert.equal(siteBasePath('fr', 'monrestaurant', '/fr'), '/fr');
  assert.equal(siteBasePath('fr', 'monrestaurant', '/fr/checkout'), '/fr');
  assert.equal(siteBasePath('fr', 'monrestaurant', '/fr/order/x'), '/fr');
  assert.equal(siteBasePath('fr', 'monrestaurant', '/fr/monrestaurant'), '/fr/monrestaurant');
  assert.equal(siteBasePath('fr', 'monrestaurant', '/fr/monrestaurant/checkout'), '/fr/monrestaurant');
  assert.equal(siteBasePath('fr', 'monrestaurant', '/fr/monrestaurant-2'), '/fr', 'un autre nom qui commence pareil n’est pas le restaurant');
  assert.equal(siteBasePath('fr', 'monrestaurant', ''), '/fr/monrestaurant', 'rendu serveur : forme complète');
  ok('liens internes : /fr/checkout sur le domaine du restaurant, /fr/<restaurant>/checkout sur la plateforme');
}

/** Résolveur DNS factice : on y décrit ce que « le DNS » répond. */
function fakeDns(records: { txt?: Record<string, string[][]>; cname?: Record<string, string[]>; a?: Record<string, string[]>; fail?: string[] }): DnsResolver {
  const fail = new Set(records.fail ?? []);
  const miss = () => Object.assign(new Error('ENODATA'), { code: 'ENODATA' });
  return {
    resolveTxt: async (h) => {
      if (fail.has('txt')) throw Object.assign(new Error('timeout'), { code: 'ETIMEOUT' });
      const v = records.txt?.[h];
      if (!v) throw miss();
      return v;
    },
    resolveCname: async (h) => {
      if (fail.has('cname')) throw Object.assign(new Error('timeout'), { code: 'ETIMEOUT' });
      const v = records.cname?.[h];
      if (!v) throw miss();
      return v;
    },
    resolve4: async (h) => {
      if (fail.has('a')) throw Object.assign(new Error('timeout'), { code: 'ETIMEOUT' });
      const v = records.a?.[h];
      if (!v) throw miss();
      return v;
    },
  };
}

async function dns() {
  console.log('Instructions et vérification DNS');
  const target = { cnameTargets: ['cname.vercel-dns.com'], apexIps: ['76.76.21.21'] };
  const token = 'abcdef0123456789abcdef0123456789';

  const sub = dnsInstructions('commande.monrestaurant.fr', token, target);
  assert.equal(sub.apex, false);
  assert.deepEqual(sub.records.map((r) => [r.type, r.name, r.value]), [
    ['CNAME', 'commande', 'cname.vercel-dns.com'],
    ['TXT', '_winorder-verify.commande', `winorder-verify=${token}`],
  ]);
  const apex = dnsInstructions('monrestaurant.fr', token, target);
  assert.equal(apex.apex, true);
  assert.deepEqual(apex.records.map((r) => [r.type, r.name, r.value]), [
    ['A', '@', '76.76.21.21'],
    ['TXT', '_winorder-verify', `winorder-verify=${token}`],
  ]);
  assert.ok(sub.steps.length >= 4 && sub.tips.length >= 2);
  ok('instructions : CNAME + TXT pour un sous-domaine, A + TXT pour un domaine nu, noms courts et complets');

  const good = fakeDns({ txt: { [verifyHost('commande.monrestaurant.fr')]: [[verifyValue(token)]] }, cname: { 'commande.monrestaurant.fr': ['cname.vercel-dns.com.'] } });
  const r1 = await checkDomainDns('commande.monrestaurant.fr', token, target, good);
  assert.equal(r1.ok, true);
  assert.equal(r1.txt.state, 'ok');
  assert.equal(r1.routing.state, 'ok');
  ok('DNS correct (CNAME avec point final, TXT) → vérifié');

  const split = fakeDns({ txt: { [verifyHost('commande.monrestaurant.fr')]: [[`winorder-verify=${token.slice(0, 10)}`, token.slice(10)]] }, a: { 'commande.monrestaurant.fr': ['76.76.21.21'] } });
  assert.equal((await checkDomainDns('commande.monrestaurant.fr', token, target, split)).ok, true);
  ok('TXT découpé en plusieurs morceaux et CNAME « aplati » en adresse A : acceptés');

  const nothing = await checkDomainDns('commande.monrestaurant.fr', token, target, fakeDns({}));
  assert.equal(nothing.ok, false);
  assert.equal(nothing.txt.state, 'missing');
  assert.equal(nothing.routing.state, 'missing');
  assert.ok(nothing.messages.some((m) => m.includes('TXT')) && nothing.messages.some((m) => m.includes('CNAME')));
  ok('rien de configuré : messages précis (quel enregistrement ajouter), aucun jargon technique brut');

  const wrongTxt = await checkDomainDns('commande.monrestaurant.fr', token, target, fakeDns({ txt: { [verifyHost('commande.monrestaurant.fr')]: [['winorder-verify=autre']] }, cname: { 'commande.monrestaurant.fr': ['cname.vercel-dns.com'] } }));
  assert.equal(wrongTxt.ok, false);
  assert.equal(wrongTxt.txt.state, 'mismatch');
  const wrongRoute = await checkDomainDns('commande.monrestaurant.fr', token, target, fakeDns({ txt: { [verifyHost('commande.monrestaurant.fr')]: [[verifyValue(token)]] }, cname: { 'commande.monrestaurant.fr': ['autre.hebergeur.net'] } }));
  assert.equal(wrongRoute.ok, false);
  assert.equal(wrongRoute.routing.state, 'wrong');
  assert.ok(wrongRoute.messages.join(' ').includes('autre.hebergeur.net'));
  ok('mauvaise valeur TXT ou mauvaise cible CNAME : refusé, avec ce qui a été trouvé');

  const apexOk = await checkDomainDns('monrestaurant.fr', token, target, fakeDns({ txt: { [verifyHost('monrestaurant.fr')]: [[verifyValue(token)]] }, a: { 'monrestaurant.fr': ['76.76.21.21'] } }));
  assert.equal(apexOk.ok, true);
  const apexWrong = await checkDomainDns('monrestaurant.fr', token, target, fakeDns({ txt: { [verifyHost('monrestaurant.fr')]: [[verifyValue(token)]] }, a: { 'monrestaurant.fr': ['1.2.3.4'] } }));
  assert.equal(apexWrong.routing.state, 'wrong');
  ok('domaine nu : adresse A vérifiée');

  const down = await checkDomainDns('commande.monrestaurant.fr', token, target, fakeDns({ fail: ['txt', 'cname', 'a'] }));
  assert.equal(down.ok, false);
  assert.equal(down.txt.state, 'error');
  assert.equal(down.routing.state, 'error');
  ok('panne du service de noms : état « erreur » distinct de « manquant » (le gérant n’est pas accusé à tort)');
}

async function hebergeur() {
  console.log('Hébergeur (Vercel) et Apple Pay');
  assert.deepEqual(hostingConfig({}), { mode: 'manual' });
  assert.deepEqual(hostingConfig({ VERCEL_API_TOKEN: 't' }), { mode: 'manual' });
  assert.equal(hostingConfig({ VERCEL_API_TOKEN: 't', VERCEL_PROJECT_ID: 'p', VERCEL_TEAM_ID: 'team' }).mode, 'vercel');
  const manual = await hostingAdd('commande.monrestaurant.fr', { env: {} });
  assert.equal(manual.state, 'manual');
  assert.equal((await hostingStatus('commande.monrestaurant.fr', { env: {} })).state, 'manual');
  assert.equal(await hostingRemove('commande.monrestaurant.fr', { env: {} }), true);
  ok('sans clés : mode manuel, rien ne casse (ajout, état et retrait répondent « manuel »)');

  const env = { VERCEL_API_TOKEN: 'secret-token', VERCEL_PROJECT_ID: 'prj_1', VERCEL_TEAM_ID: 'team_1' };
  const seen: { url: string; method: string; auth: string | null; body: string | null }[] = [];
  const route = (handlers: Record<string, { status: number; body: unknown }>): typeof fetch =>
    (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = String(input);
      const method = init?.method ?? 'GET';
      seen.push({ url: u, method, auth: new Headers(init?.headers).get('authorization'), body: typeof init?.body === 'string' ? init.body : null });
      const key = Object.keys(handlers).find((k) => k.split(' ')[0] === method && u.includes(k.split(' ')[1]!));
      const h = key ? handlers[key]! : { status: 404, body: {} };
      return new Response(JSON.stringify(h.body), { status: h.status, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;

  const added = await hostingAdd('commande.monrestaurant.fr', {
    env,
    fetchImpl: route({ 'POST /v10/projects/prj_1/domains': { status: 200, body: { name: 'commande.monrestaurant.fr', verified: true } }, 'GET /v9/projects/prj_1/domains/': { status: 200, body: { verified: true } }, 'GET /v6/domains/': { status: 200, body: { misconfigured: false } } }),
  });
  assert.equal(added.state, 'ok');
  assert.ok(seen[0]!.url.includes('teamId=team_1') && seen[0]!.auth === 'Bearer secret-token' && seen[0]!.body === JSON.stringify({ name: 'commande.monrestaurant.fr' }));
  ok('API Vercel : le domaine est ajouté au projet (clé en en-tête, équipe en paramètre) puis son état est relu');

  const pending = await hostingAdd('commande.monrestaurant.fr', { env, fetchImpl: route({ 'POST /v10/projects/prj_1/domains': { status: 200, body: {} }, 'GET /v9/projects/prj_1/domains/': { status: 200, body: { verified: true } }, 'GET /v6/domains/': { status: 200, body: { misconfigured: true } } }) });
  assert.equal(pending.state, 'pending');
  const already = await hostingAdd('commande.monrestaurant.fr', { env, fetchImpl: route({ 'POST /v10/projects/prj_1/domains': { status: 409, body: { error: { code: 'domain_already_in_use_by_you', message: 'x' } } }, 'GET /v9/projects/prj_1/domains/': { status: 200, body: { verified: true } }, 'GET /v6/domains/': { status: 200, body: { misconfigured: false } } }) });
  assert.equal(already.state, 'ok');
  const other = await hostingAdd('commande.monrestaurant.fr', { env, fetchImpl: route({ 'POST /v10/projects/prj_1/domains': { status: 409, body: { error: { code: 'domain_already_in_use', message: 'Domain is already in use by another project' } } } }) });
  assert.equal(other.state, 'error');
  const denied = await hostingAdd('commande.monrestaurant.fr', { env, fetchImpl: route({ 'POST /v10/projects/prj_1/domains': { status: 403, body: { error: { code: 'forbidden', message: 'no' } } } }) });
  assert.equal(denied.state, 'error');
  assert.ok(!denied.message.includes('secret-token'));
  const boom = await hostingAdd('commande.monrestaurant.fr', { env, fetchImpl: (async () => { throw new Error('réseau'); }) as typeof fetch });
  assert.equal(boom.state, 'error');
  assert.equal(await hostingRemove('commande.monrestaurant.fr', { env, fetchImpl: route({ 'DELETE /v9/projects/prj_1/domains/': { status: 200, body: {} } }) }), true);
  assert.equal(await hostingRemove('commande.monrestaurant.fr', { env, fetchImpl: route({ 'DELETE /v9/projects/prj_1/domains/': { status: 404, body: {} } }) }), true);
  assert.equal(await hostingRemove('commande.monrestaurant.fr', { env, fetchImpl: route({ 'DELETE /v9/projects/prj_1/domains/': { status: 500, body: {} } }) }), false);
  ok('hébergeur : en attente de DNS, déjà présent, utilisé ailleurs, accès refusé (sans fuite de la clé), panne réseau, retrait');

  assert.equal((await registerApplePayDomain('commande.monrestaurant.fr', 'acct_test12345678', { enabled: false })).state, 'manual');
  const created: string[] = [];
  const okStripe = {
    paymentMethodDomains: {
      create: async (p: { domain_name: string }) => (created.push(p.domain_name), { id: 'pmd_1' }),
      list: async () => ({ data: [] }),
      validate: async () => ({ id: 'pmd_1', apple_pay: { status: 'active' } }),
    },
  };
  assert.equal((await registerApplePayDomain('commande.monrestaurant.fr', 'acct_test12345678', { enabled: true, stripe: okStripe })).state, 'registered');
  assert.deepEqual(created, ['commande.monrestaurant.fr']);
  const existingStripe = { paymentMethodDomains: { create: async () => { throw new Error('exists'); }, list: async () => ({ data: [{ id: 'pmd_9' }] }), validate: async () => ({ id: 'pmd_9', apple_pay: { status: 'active' } }) } };
  assert.equal((await registerApplePayDomain('commande.monrestaurant.fr', 'acct_test12345678', { enabled: true, stripe: existingStripe })).state, 'registered');
  const inactive = { paymentMethodDomains: { create: async () => ({ id: 'pmd_2' }), list: async () => ({ data: [] }), validate: async () => ({ id: 'pmd_2', apple_pay: { status: 'inactive' } }) } };
  assert.equal((await registerApplePayDomain('commande.monrestaurant.fr', 'acct_test12345678', { enabled: true, stripe: inactive })).state, 'error');
  const broken = { paymentMethodDomains: { create: async () => { throw new Error('x'); }, list: async () => ({ data: [] }), validate: async () => ({ id: '' }) } };
  assert.equal((await registerApplePayDomain('commande.monrestaurant.fr', 'acct_test12345678', { enabled: true, stripe: broken })).state, 'error');
  ok('Apple Pay : mode manuel sans configuration ; enregistrement, domaine déjà connu, validation refusée, erreur Stripe');
}

async function baseDeDonnees() {
  console.log('Base de données : unicité, confidentialité, résolution');
  const stamp = Date.now().toString(36);
  const mk = async (suffix: string) => {
    const { data, error } = await admin.from('tenants').insert({ slug: `chk-dom-${suffix}-${stamp}`, name: `Test domaines ${suffix}`, status: 'live' }).select('id, slug').single();
    assert.ok(data && !error, error?.message);
    return data;
  };
  const a = await mk('a');
  const b = await mk('b');
  const domain = `commande-${stamp}.exemple-test.fr`;
  try {
    // deux demandes en attente pour le même domaine : permis (personne ne peut « squatter » un domaine)
    const r1 = await admin.from('tenant_domains').insert({ tenant_id: a.id, domain, kind: 'custom' }).select('*').single();
    const r2 = await admin.from('tenant_domains').insert({ tenant_id: b.id, domain, kind: 'custom' }).select('*').single();
    assert.ok(r1.data && r2.data, 'deux demandes en attente doivent coexister');
    assert.equal(r1.data.status, 'pending');
    assert.match(r1.data.verification_token, /^[0-9a-f]{32}$/);
    assert.notEqual(r1.data.verification_token, r2.data.verification_token);
    ok('deux restaurants peuvent demander le même domaine en attente ; chacun reçoit son propre jeton secret');

    // pas servi tant qu'il n'est pas vérifié
    let lk = await anon.rpc('resolve_host', { p_host: domain });
    assert.deepEqual(lk.data, [], 'un domaine en attente ne se résout pas');

    // le premier qui prouve le contrôle gagne ; l'autre ne peut plus être vérifié
    const v1 = await admin.from('tenant_domains').update({ status: 'verified', verified_at: new Date().toISOString() }).eq('id', r1.data.id);
    assert.equal(v1.error, null);
    const v2 = await admin.from('tenant_domains').update({ status: 'verified' }).eq('id', r2.data.id);
    assert.equal(v2.error?.code, '23505', 'un domaine vérifié appartient à un seul restaurant');
    ok('un domaine vérifié appartient à un seul restaurant (index d’unicité) : le second est refusé');

    lk = await anon.rpc('resolve_host', { p_host: domain.toUpperCase() });
    assert.equal(lk.data?.[0]?.slug, a.slug);
    assert.equal(lk.data?.[0]?.kind, 'custom');
    lk = await anon.rpc('resolve_host', { p_host: `${a.slug}.winorder.test`, p_root: 'winorder.test' });
    assert.equal(lk.data?.[0]?.slug, a.slug);
    assert.equal(lk.data?.[0]?.kind, 'generic');
    lk = await anon.rpc('resolve_host', { p_host: `inexistant-${stamp}.winorder.test`, p_root: 'winorder.test' });
    assert.deepEqual(lk.data, []);
    lk = await anon.rpc('resolve_host', { p_host: `${a.slug}.autre.test`, p_root: 'winorder.test' });
    assert.deepEqual(lk.data, [], 'un autre domaine racine ne donne pas une adresse automatique');
    lk = await anon.rpc('resolve_host', { p_host: `x.${a.slug}.winorder.test`, p_root: 'winorder.test' });
    assert.deepEqual(lk.data, [], 'un sous-domaine à deux niveaux n’est pas une adresse automatique');
    ok('résolution publique : domaine vérifié (insensible à la casse), adresse automatique d’un restaurant existant, rien d’autre');

    assert.equal((await anon.rpc('primary_domain', { p_slug: a.slug })).data, null, 'vérifié mais pas encore actif chez l’hébergeur : pas encore donné aux clients');
    await admin.from('tenant_domains').update({ hosting_state: 'ok' }).eq('tenant_id', a.id).eq('domain', domain);
    const pd = await anon.rpc('primary_domain', { p_slug: a.slug });
    assert.equal(pd.data, domain);
    assert.equal((await anon.rpc('primary_domain', { p_slug: b.slug })).data, null);
    ok('domaine principal exposé seulement s’il est vérifié ET actif chez l’hébergeur');

    // confidentialité
    const peek = await anon.from('tenant_domains').select('*');
    assert.deepEqual(peek.data, [], 'la clé publique ne lit aucune ligne (ni jeton, ni état)');
    const write = await anon.from('tenant_domains').insert({ tenant_id: a.id, domain: `pirate-${stamp}.fr`, kind: 'custom' });
    assert.ok(write.error, 'la clé publique ne peut rien écrire');
    assert.deepEqual((await anon.from('domain_checks').select('*')).data, []);
    ok('la clé publique ne peut ni lire (jetons) ni écrire dans les tables de domaines');

    // contraintes de forme
    for (const bad of ['Majuscule.fr', 'sans-point', 'a..b.fr', '-x.fr', 'x.fr/chemin', 'espace x.fr']) {
      const r = await admin.from('tenant_domains').insert({ tenant_id: a.id, domain: bad, kind: 'custom' });
      assert.ok(r.error, `${bad} devrait être refusé par la base`);
    }
    // un seul principal par snack
    const second = await admin.from('tenant_domains').insert({ tenant_id: a.id, domain: `deux-${stamp}.exemple-test.fr`, kind: 'custom', status: 'verified', is_primary: true });
    assert.equal(second.error, null);
    const firstPrimary = await admin.from('tenant_domains').update({ is_primary: true }).eq('id', r1.data.id);
    assert.equal(firstPrimary.error?.code, '23505', 'un seul domaine principal par restaurant');
    ok('la base refuse les noms de domaine mal formés et un second domaine principal');

    // suppression du snack → ses domaines disparaissent
    await admin.from('tenants').delete().eq('id', b.id);
    const left = await admin.from('tenant_domains').select('id').eq('tenant_id', b.id);
    assert.deepEqual(left.data, []);
    ok('supprimer un restaurant supprime ses domaines');
  } finally {
    await admin.from('tenants').delete().in('id', [a.id, b.id]);
  }
}

async function recherche() {
  console.log('Recherche en base avec cache (proxy)');
  const stamp = Date.now().toString(36);
  const { data: t } = await admin.from('tenants').insert({ slug: `chk-lk-${stamp}`, name: 'Test recherche', status: 'live' }).select('id, slug').single();
  assert.ok(t);
  const domain = `lk-${stamp}.exemple-test.fr`;
  try {
    await admin.from('tenant_domains').insert({ tenant_id: t.id, domain, kind: 'custom', status: 'verified', verified_at: new Date().toISOString() });
    let now = 1_000_000;
    let calls = 0;
    const counting: typeof fetch = ((input: RequestInfo | URL, init?: RequestInit) => (calls++, fetch(input, init))) as typeof fetch;
    const lookup = createHostLookup({ fetchImpl: counting, now: () => now });

    const r1 = await lookup(domain, null);
    assert.equal(r1?.slug, t.slug);
    assert.equal(r1?.defaultLocale, 'fr');
    await lookup(domain, null);
    assert.equal(calls, 1, 'la deuxième recherche vient du cache');
    ok('recherche réelle avec la clé publique, puis cache de 60 secondes');

    now += 61_000;
    await lookup(domain, null);
    assert.equal(calls, 2, 'le cache expire après 60 secondes');
    invalidateHostCache(domain);
    await lookup(domain, null);
    assert.equal(calls, 3, 'l’invalidation oublie l’hôte tout de suite');
    ok('le cache expire et peut être invalidé (ajout / retrait d’un domaine)');

    const unknown = `inconnu-${stamp}.exemple-test.fr`;
    assert.equal(await lookup(unknown, null), null);
    const before = calls;
    now += 5_000;
    assert.equal(await lookup(unknown, null), null);
    assert.equal(calls, before, 'un hôte inconnu est aussi mis en cache (15 s) : un robot ne fait pas tomber la base');
    ok('hôte inconnu mis en cache brièvement');

    // panne de la base : on réutilise la dernière réponse connue (jusqu'à 10 minutes) ; sans réponse connue, l'erreur remonte
    await lookup(domain, null); // réponse fraîche en mémoire
    now += 120_000; // le cache de 60 s est expiré, mais la réponse reste utilisable en secours
    const failing = createHostLookup({ fetchImpl: (async () => { throw new Error('base injoignable'); }) as typeof fetch, now: () => now });
    assert.equal((await failing(domain, null))?.slug, t.slug, 'dernière réponse connue réutilisée');
    await assert.rejects(() => failing(`jamais-vu-${stamp}.exemple-test.fr`, null), 'sans réponse connue, l’erreur remonte');
    now += 11 * 60_000;
    await assert.rejects(() => failing(domain, null), 'une réponse trop ancienne (plus de 10 minutes) n’est plus utilisée');
    const serverError = createHostLookup({ fetchImpl: (async () => new Response('x', { status: 500 })) as typeof fetch, now: () => now });
    await assert.rejects(() => serverError(`autre-${stamp}.exemple-test.fr`, null), 'une erreur serveur remonte');
    ok('base injoignable : dernière réponse connue réutilisée 10 minutes ; sinon erreur franche (jamais de « domaine inconnu » inventé)');
  } finally {
    await admin.from('tenants').delete().eq('id', t.id);
  }
}

async function verificationBoutEnBout() {
  console.log('Vérification d’un domaine de bout en bout');
  const stamp = Date.now().toString(36);
  const mk = async (s: string) => (await admin.from('tenants').insert({ slug: `chk-vf-${s}-${stamp}`, name: `Test vérif ${s}`, status: 'live' }).select('id, slug').single()).data!;
  const a = await mk('a');
  const b = await mk('b');
  const domain = `vf-${stamp}.exemple-test.fr`;
  try {
    const { data: row } = await admin.from('tenant_domains').insert({ tenant_id: a.id, domain, kind: 'custom' }).select('*').single();
    assert.ok(row);
    const { data: rowB } = await admin.from('tenant_domains').insert({ tenant_id: b.id, domain, kind: 'custom' }).select('*').single();
    assert.ok(rowB);
    const goodFor = (r: { domain: string; verification_token: string }) => fakeDns({ txt: { [verifyHost(r.domain)]: [[verifyValue(r.verification_token)]] }, cname: { [r.domain]: ['cname.vercel-dns.com'] } });
    let clock = new Date('2026-12-04T10:00:00Z');
    const common = { now: () => clock, addToHosting: async () => ({ state: 'manual' as const, message: 'manuel' }) };

    // rien configuré : en attente, pas d'erreur
    const empty = await verifyDomainRow(row, { ...common, resolver: fakeDns({}) });
    assert.ok(!empty.throttled);
    if (!empty.throttled) {
      assert.equal(empty.verified, false);
      assert.equal(empty.status, 'pending');
    }
    // trop tôt : refusé
    const { data: fresh1 } = await admin.from('tenant_domains').select('*').eq('id', row.id).single();
    const early = await verifyDomainRow(fresh1!, { ...common, resolver: fakeDns({}), now: () => new Date(clock.getTime() + 1000) });
    assert.equal(early.throttled, true);
    ok('rien de configuré → « en attente » ; une vérification trop rapprochée est refusée (limite de fréquence)');

    // mauvaise configuration : erreur lisible
    clock = new Date(clock.getTime() + CHECK_THROTTLE_MS + 1000);
    const { data: fresh2 } = await admin.from('tenant_domains').select('*').eq('id', row.id).single();
    const wrong = await verifyDomainRow(fresh2!, { ...common, now: () => clock, resolver: fakeDns({ txt: { [verifyHost(domain)]: [['winorder-verify=faux']] }, cname: { [domain]: ['cname.vercel-dns.com'] } }) });
    assert.ok(!wrong.throttled && wrong.status === 'error' && wrong.verified === false);
    const { data: afterWrong } = await admin.from('tenant_domains').select('status, last_error').eq('id', row.id).single();
    assert.equal(afterWrong?.status, 'error');
    assert.ok(afterWrong?.last_error);
    assert.deepEqual((await anon.rpc('resolve_host', { p_host: domain })).data, []);
    ok('preuve DNS fausse → « à corriger » avec le message, domaine toujours non servi');

    // tout est bon : vérifié, principal, servi
    clock = new Date(clock.getTime() + CHECK_THROTTLE_MS + 1000);
    const { data: fresh3 } = await admin.from('tenant_domains').select('*').eq('id', row.id).single();
    const good = await verifyDomainRow(fresh3!, { ...common, now: () => clock, resolver: goodFor(fresh3!) });
    assert.ok(!good.throttled && good.verified && good.status === 'verified');
    const { data: done } = await admin.from('tenant_domains').select('*').eq('id', row.id).single();
    assert.equal(done?.status, 'verified');
    assert.equal(done?.is_primary, true, 'le premier domaine vérifié devient le principal');
    assert.equal(done?.hosting_state, 'manual');
    assert.equal(done?.last_error, null);
    assert.equal((await anon.rpc('resolve_host', { p_host: domain })).data?.[0]?.slug, a.slug);
    const { count } = await admin.from('domain_checks').select('id', { count: 'exact', head: true }).eq('domain_id', row.id);
    assert.equal(count, 3, "une vérification refusée par la limite de fréquence n’est pas enregistrée");
    ok('DNS correct → vérifié, principal, servi ; en mode manuel l’activation chez l’hébergeur reste « à faire » ; historique conservé');

    // l'autre snack ne peut plus s'approprier le domaine
    clock = new Date(clock.getTime() + CHECK_THROTTLE_MS + 1000);
    const lost = await verifyDomainRow(rowB, { ...common, now: () => clock, resolver: goodFor(rowB) });
    assert.ok(!lost.throttled && lost.verified === false && lost.status === 'error');
    assert.equal((await anon.rpc('resolve_host', { p_host: domain })).data?.[0]?.slug, a.slug, 'le domaine reste chez le premier restaurant');
    ok('un second restaurant qui publie aussi la preuve ne peut pas prendre un domaine déjà vérifié');

    // une panne du DNS ne dégrade jamais un domaine vérifié ; un vrai changement le remet « à corriger »
    clock = new Date(clock.getTime() + CHECK_THROTTLE_MS + 1000);
    const { data: fresh4 } = await admin.from('tenant_domains').select('*').eq('id', row.id).single();
    const outage = await verifyDomainRow(fresh4!, { ...common, now: () => clock, resolver: fakeDns({ fail: ['txt', 'cname', 'a'] }) });
    assert.ok(!outage.throttled && outage.status === 'verified');
    clock = new Date(clock.getTime() + CHECK_THROTTLE_MS + 1000);
    const { data: fresh5 } = await admin.from('tenant_domains').select('*').eq('id', row.id).single();
    const moved = await verifyDomainRow(fresh5!, { ...common, now: () => clock, resolver: fakeDns({ txt: { [verifyHost(domain)]: [[verifyValue(fresh5!.verification_token)]] }, cname: { [domain]: ['ailleurs.example.net'] } }) });
    assert.ok(!moved.throttled && moved.status === 'error');
    ok('panne du service de noms : un domaine vérifié reste actif ; domaine déplacé ailleurs : repasse « à corriger »');

    // hébergeur : l'état est enregistré
    const { data: fresh6 } = await admin.from('tenant_domains').select('*').eq('id', row.id).single();
    clock = new Date(clock.getTime() + CHECK_THROTTLE_MS + 1000);
    const viaHosting = await verifyDomainRow(fresh6!, {
      ...common,
      now: () => clock,
      resolver: goodFor(fresh6!),
      addToHosting: async () => ({ state: 'ok', message: 'actif' }),
      registerApplePay: async () => ({ state: 'registered', message: 'ok' }),
    });
    assert.ok(!viaHosting.throttled && viaHosting.verified);
    const { data: hosted } = await admin.from('tenant_domains').select('hosting_state, apple_pay_state').eq('id', row.id).single();
    assert.deepEqual(hosted, { hosting_state: 'ok', apple_pay_state: 'registered' });
    ok('hébergeur actif → Apple Pay enregistré ; les deux états sont mémorisés');
  } finally {
    await admin.from('tenants').delete().in('id', [a.id, b.id]);
  }
}

async function centreDeConnexion() {
  console.log('Centre de connexion');
  const { data: tenant } = await admin.from('tenants').select('*').eq('slug', 'demo').single();
  assert.ok(tenant);
  const data = await loadConnections(tenant, 'demo');
  assert.deepEqual(data.rows.map((r) => r.key), ['payments', 'domain', 'email', 'golive']);
  for (const row of data.rows) {
    assert.ok(['ok', 'warn', 'todo'].includes(row.state));
    assert.ok(row.summary.length > 20, `${row.key} : explication manquante`);
    if (row.state !== 'ok') assert.ok(row.next && row.next.length > 10, `${row.key} : prochaine action manquante`);
  }
  const golive = data.rows.find((r) => r.key === 'golive')!;
  assert.ok(golive.checks && golive.checks.length > 0, 'la mise en ligne reflète le registre des contrôles');
  ok('quatre lignes (paiement, domaine, e-mails, mise en ligne), chacune avec son explication et sa prochaine action ; la mise en ligne lit le registre des contrôles');

  const e = (mode: 'log' | 'resend', sender: { apiKey: string; from: string } | null, tenantInfo: { contactEmail: string | null; failed30d: number }) =>
    getEmailStatus('t', { mode, sender, readTenant: async () => tenantInfo });
  const sender = { apiKey: 'k', from: 'Winorder <no-reply@winorder.app>' };
  assert.equal((await e('log', null, { contactEmail: null, failed30d: 0 })).state, 'not_configured');
  assert.equal((await e('resend', null, { contactEmail: 'a@b.fr', failed30d: 0 })).state, 'partial');
  assert.equal((await e('resend', sender, { contactEmail: null, failed30d: 0 })).state, 'partial');
  const failing = await e('resend', sender, { contactEmail: 'a@b.fr', failed30d: 3 });
  assert.equal(failing.state, 'partial');
  assert.ok(failing.summary.includes('3'));
  assert.equal((await e('resend', sender, { contactEmail: 'a@b.fr', failed30d: 0 })).state, 'ready');
  const broken = await getEmailStatus('t', { mode: 'resend', sender, readTenant: async () => { throw new Error('x'); } });
  assert.equal(broken.state, 'partial');
  ok('e-mails : mode journal, clé incomplète, adresse de contact absente, échecs récents, tout prêt, base en panne');

  const own = await loadConnections({ ...tenant, status: 'live' }, 'demo');
  assert.ok(['ok', 'warn'].includes(own.rows.find((r) => r.key === 'golive')!.state));
}

async function main() {
  normalisation();
  configuration();
  await resolution();
  routage();
  await dns();
  await hebergeur();
  await baseDeDonnees();
  await recherche();
  await verificationBoutEnBout();
  await centreDeConnexion();
  console.log(`\n${passed} vérifications réussies.`);
}

main().catch((e) => {
  console.error('\nÉCHEC :', e instanceof Error ? e.stack ?? e.message : e);
  process.exit(1);
});
