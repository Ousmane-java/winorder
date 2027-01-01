/**
 * Vérifications de SÉCURITÉ (base LOCALE + serveur de développement).
 * Lancer : npx tsx --conditions=react-server --env-file=.env.local scripts/check-securite.ts
 *
 * Couvre : redirection sûre, politique de double authentification, en-têtes, limitation de débit partagée (atomicité),
 * double authentification réelle (TOTP) de bout en bout, isolation des droits, routes publiques (webhook, cron, rapports CSP).
 * Les tests HTTP sont ignorés (avec un message) si le serveur de développement n'est pas joignable.
 * Toutes les données de test sont créées puis nettoyées.
 */
import './local-only';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createClient, type Session } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';
import { hashIdentity, rateKey, rateLimitPeek, rateLimitReset, rateLimitTake } from '../src/lib/rate-limit';
import { csvCell } from '../src/lib/csv';
import { PRIVATE_PREFIXES, buildCsp, buildSecurityHeaders } from '../src/lib/security/headers';
import { isMfaRequired, mfaGate, mfaMode, parseTenantPolicy } from '../src/lib/security/mfa-policy';
import { safeNext } from '../src/lib/security/safe-redirect';
import { ACCOUNT_COOKIE, RESET_COOKIE, WINORDER_COOKIE, cookieFor, loginTargets, parseSpace, sessionNames, snackCookie, spaceFor, withSpace } from '../src/lib/supabase/space';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const BASE = process.env.CHECK_BASE_URL ?? 'http://localhost:3210';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(url, serviceKey, opts);

let passed = 0;
let skipped = 0;
const ok = (name: string) => {
  console.log(`  ✓ ${name}`);
  passed++;
};
const skip = (name: string, why: string) => {
  console.log(`  ○ ${name} (ignoré : ${why})`);
  skipped++;
};
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ règles pures */

function pureRules() {
  console.log('Règles pures : redirection, politique MFA, CSV, en-têtes');

  // redirection après connexion : jamais vers un autre site
  assert.equal(safeNext('/admin/demo?x=1#a'), '/admin/demo?x=1#a');
  assert.equal(safeNext('/account'), '/account');
  for (const evil of ['//evil.com', '/\\evil.com', '\\\\evil.com', 'https://evil.com', 'javascript:alert(1)', '/\tevil.com', '/\nevil.com', '', '   ', 'admin', '/' + 'a'.repeat(400)]) {
    assert.equal(safeNext(evil), '/admin', `redirection refusée : ${JSON.stringify(evil).slice(0, 40)}`);
  }
  assert.equal(safeNext(undefined), '/admin');
  assert.equal(safeNext(42), '/admin');
  assert.equal(safeNext('//evil.com', '/login'), '/login');
  ok('redirection après connexion : seulement des pages du site (// , /\\ , adresses absolues, javascript:, caractères de contrôle refusés)');

  // CSV : formules neutralisées (aide partagée src/lib/csv.ts)
  assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
  assert.equal(csvCell('+33612345678'), `"'+33612345678"`);
  assert.equal(csvCell('-1'), `"'-1"`);
  assert.equal(csvCell('@SUM(A1)'), `"'@SUM(A1)"`);
  assert.equal(csvCell('\t=1'), `"'\t=1"`);
  assert.equal(csvCell('Léa'), '"Léa"');
  assert.equal(csvCell(12), '"12"');
  ok('export CSV : une cellule qui commence par = + - @ ne devient jamais une formule');

  // politique de double authentification
  assert.equal(mfaMode({ NODE_ENV: 'production' }), 'enforce');
  assert.equal(mfaMode({ NODE_ENV: 'development' }), 'off');
  assert.equal(mfaMode({ NODE_ENV: 'production', MFA_POLICY: 'off' }), 'off');
  assert.equal(mfaMode({ NODE_ENV: 'development', MFA_POLICY: 'enforce' }), 'enforce');
  assert.equal(parseTenantPolicy('managers'), 'managers');
  assert.equal(parseTenantPolicy('n’importe quoi'), 'off');
  assert.equal(isMfaRequired('operator', 'off', 'enforce'), true);
  assert.equal(isMfaRequired('operator', 'off', 'off'), false);
  assert.equal(isMfaRequired('manager', 'off', 'enforce'), false);
  assert.equal(isMfaRequired('manager', 'managers', 'enforce'), true);
  assert.equal(isMfaRequired('manager', 'all', 'enforce'), true);
  assert.equal(isMfaRequired('staff', 'managers', 'enforce'), false);
  assert.equal(isMfaRequired('staff', 'all', 'enforce'), true);
  assert.equal(isMfaRequired('staff', 'all', 'off'), false);
  ok('politique MFA : opérateur obligatoire en production ; gérant selon le restaurant ; équipe seulement si « tous »');

  assert.equal(mfaGate({ required: false, hasVerifiedFactor: false, level: 'aal1' }), 'ok');
  assert.equal(mfaGate({ required: true, hasVerifiedFactor: false, level: 'aal1' }), 'enroll');
  assert.equal(mfaGate({ required: false, hasVerifiedFactor: true, level: 'aal1' }), 'verify');
  assert.equal(mfaGate({ required: true, hasVerifiedFactor: true, level: 'aal1' }), 'verify');
  assert.equal(mfaGate({ required: true, hasVerifiedFactor: true, level: 'aal2' }), 'ok');
  assert.equal(mfaGate({ required: false, hasVerifiedFactor: true, level: 'aal2' }), 'ok');
  assert.equal(mfaGate({ required: true, hasVerifiedFactor: true, level: null }), 'verify');
  ok('contrôle de session : code à valider si le compte l’a activé (même non obligatoire) ; activation exigée si obligatoire');

  // en-têtes de sécurité
  const prod = buildSecurityHeaders({ isDev: false, supabaseUrl: 'https://abc.supabase.co' });
  const dev = buildSecurityHeaders({ isDev: true, supabaseUrl: 'http://127.0.0.1:54421' });
  const get = (rules: typeof prod, source: string, key: string) => rules.find((r) => r.source === source)?.headers.find((h) => h.key === key)?.value ?? '';
  const csp = get(prod, '/:path*', 'Content-Security-Policy');
  for (const must of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'", "script-src-attr 'none'", 'https://js.stripe.com', 'https://abc.supabase.co', 'upgrade-insecure-requests', 'report-uri /api/csp-report']) {
    assert.ok(csp.includes(must), `CSP contient ${must}`);
  }
  assert.ok(!csp.includes("'unsafe-eval'"), 'pas d’eval en production');
  assert.ok(!csp.includes('*.supabase.co'), 'pas de joker sur Supabase');
  assert.ok(get(dev, '/:path*', 'Content-Security-Policy').includes("'unsafe-eval'"), 'eval toléré en développement seulement');
  assert.ok(!get(dev, '/:path*', 'Content-Security-Policy').includes('upgrade-insecure-requests'));
  assert.ok(get(prod, '/:path*', 'Strict-Transport-Security').includes('max-age=63072000'));
  assert.equal(get(dev, '/:path*', 'Strict-Transport-Security'), '');
  assert.equal(get(prod, '/:path*', 'X-Content-Type-Options'), 'nosniff');
  assert.ok(get(prod, '/:path*', 'Permissions-Policy').includes('camera=()'));
  assert.ok(get(prod, '/:path*', 'Permissions-Policy').includes('payment=(self "https://js.stripe.com")'));
  assert.ok(get(prod, '/:path*', 'Cross-Origin-Opener-Policy').includes('same-origin'));
  assert.ok(get(prod, '/:path*', 'Content-Security-Policy-Report-Only').includes('/storage/v1/object/public/tenant-assets/'), 'variante stricte observée');
  for (const p of [...PRIVATE_PREFIXES.map((x) => `/${x}/:path*`), '/login']) {
    assert.ok(get(prod, p, 'Content-Security-Policy').includes("frame-ancestors 'none'"), `${p} : jamais dans un cadre`);
    assert.equal(get(prod, p, 'X-Frame-Options'), 'DENY');
    assert.ok(get(prod, p, 'Cache-Control').includes('no-store'), `${p} : pas de mise en cache`);
  }
  assert.ok(buildCsp({ isDev: false, supabaseUrl: '' }).length > 100, 'fonctionne sans Supabase configuré');
  ok('en-têtes : CSP stricte (sans eval en production, Stripe seul tiers), HSTS, cadres interdits et pas de cache sur les zones privées');

  // le code utilise bien les protections (garde-fous contre une régression silencieuse)
  const promo = read('src/app/actions/promo.ts');
  assert.ok(!/new Map\(/.test(promo) && /rateLimit/.test(promo), 'codes promo : limite partagée, plus de mémoire locale');
  const orders = read('src/app/actions/orders.ts');
  assert.ok(/rateLimitTake/.test(orders) && !/x-forwarded-for/.test(orders), 'commandes : limite partagée, adresse lue par clientIp');
  const auth = read('src/app/actions/auth.ts');
  assert.ok(/safeNext/.test(auth) && /rateLimitTake/.test(auth) && /scope: 'others'/.test(auth), 'connexion : redirection sûre, limite partagée, autres appareils déconnectés au changement de mot de passe');
  assert.ok(!/Attends une minute/.test(auth), 'mot de passe oublié : aucune réponse ne révèle si le compte existe');
  const lib = read('src/lib/auth.ts');
  assert.ok(/export async function getAccess[\s\S]*mfaGateFor/.test(lib), 'getAccess contrôle la double authentification');
  assert.ok(/assertOperator[\s\S]*mfaGateFor\('operator'\)/.test(lib), 'assertOperator contrôle la double authentification');
  for (const f of ['src/app/(app)/console/restaurants/[slug]/export/route.ts', 'src/app/(app)/console/contracts/[id]/word/route.ts', 'src/app/(app)/console/contracts/[id]/signed/route.ts']) assert.ok(read(f).includes('getOperatorForRoute'), `${f} : opérateur + double authentification`);
  assert.ok(read('next.config.ts').includes('buildSecurityHeaders'));
  ok('garde-fous de code : limites partagées, double authentification dans l’accès, exports opérateur protégés');

  // la console fait marcher la plateforme : elle ne charge ni les commandes, ni les clients, ni les ventes des snacks
  const under = (dir: string) => (readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f}`);
  const consoleFiles = [...under('src/app/(app)/console'), ...under('src/components/console'), 'src/lib/data/platform.ts', 'src/app/actions/console.ts'];
  assert.ok(consoleFiles.length > 20);
  for (const f of consoleFiles) {
    const found = read(f).match(/customer_name|customer_phone|order_items|loadStats|searchAllOrders|searchOrders|loadOrdersBetween|data\/orders|data\/stats|data\/service-report/);
    assert.ok(!found, `${f} : la console ne doit pas toucher aux commandes des restaurants (${found?.[0]})`);
  }
  ok('console opérateur : aucun fichier ne charge les commandes, les clients ou les ventes d’un restaurant');
}

/* ------------------------------------------------------------------ limitation de débit partagée */

async function rateLimits() {
  console.log('Limitation de débit partagée (base de données)');
  const keys: string[] = [];
  const key = (suffix: string) => {
    const k = `check-securite:${suffix}:${randomUUID()}`;
    keys.push(k);
    return k;
  };
  const take = async (k: string, limit: number, windowSeconds: number, cost = 1) => {
    const { data, error } = await admin.rpc('rate_limit_take', { p_key: k, p_limit: limit, p_window_seconds: windowSeconds, p_cost: cost });
    assert.ok(!error, error?.message);
    return data![0]!;
  };

  try {
    // atomicité : 60 appels SIMULTANÉS, limite 20 → exactement 20 autorisés
    const k = key('concurrence');
    const results = await Promise.all(Array.from({ length: 60 }, () => take(k, 20, 3600)));
    assert.equal(results.filter((r) => r.allowed).length, 20, 'exactement la limite');
    assert.equal(results.filter((r) => !r.allowed).length, 40);
    ok('60 requêtes simultanées pour une limite de 20 : exactement 20 passent (compteur atomique, aucun dépassement)');

    // attente conseillée raisonnable
    const blocked = await take(k, 20, 3600);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retry_after_seconds > 0 && blocked.retry_after_seconds <= 7200, `attente conseillée : ${blocked.retry_after_seconds}s`);
    ok('quand c’est bloqué, une attente conseillée (secondes) est renvoyée');

    // « peek » ne consomme rien
    const kp = key('peek');
    const peek = async () => (await admin.rpc('rate_limit_peek', { p_key: kp, p_limit: 3, p_window_seconds: 3600 })).data![0]!;
    assert.equal((await peek()).allowed, true);
    assert.equal((await peek()).current_hits, 0);
    await take(kp, 3, 3600);
    await take(kp, 3, 3600);
    assert.equal((await peek()).allowed, true, '2 sur 3 : il reste une place');
    await take(kp, 3, 3600);
    assert.equal((await peek()).allowed, false, '3 sur 3 : plus de place');
    assert.equal((await peek()).current_hits, 3, 'regarder ne compte pas');
    ok('« regarder » un compteur ne le fait jamais avancer ; plein quand la limite est atteinte');

    // remise à zéro
    await admin.rpc('rate_limit_reset', { p_key: kp });
    assert.equal((await peek()).allowed, true);
    assert.equal((await peek()).current_hits, 0);
    ok('remise à zéro d’un compteur (ex. après une connexion réussie)');

    // coût > limite
    const kc = key('cout');
    assert.equal((await take(kc, 3, 3600, 5)).allowed, false);
    ok('un appel qui coûte plus que la limite est refusé');

    // la fenêtre se libère : limite 3 par fenêtre de 2 s → libre après 2 fenêtres
    const kw = key('fenetre');
    for (let i = 0; i < 3; i++) assert.equal((await take(kw, 3, 2)).allowed, true);
    assert.equal((await take(kw, 3, 2)).allowed, false);
    await sleep(4300);
    assert.equal((await take(kw, 3, 2)).allowed, true, 'libéré après deux fenêtres');
    ok('le blocage se lève tout seul avec le temps (fenêtre glissante)');

    // appels invalides refusés
    const bad = await admin.rpc('rate_limit_take', { p_key: 'x'.repeat(250), p_limit: 3, p_window_seconds: 60, p_cost: 1 });
    assert.ok(bad.error, 'clé trop longue refusée');
    const bad2 = await admin.rpc('rate_limit_take', { p_key: 'ok', p_limit: 0, p_window_seconds: 60, p_cost: 1 });
    assert.ok(bad2.error, 'limite nulle refusée');
    ok('appels invalides refusés par la base');

    // bibliothèque : aucune adresse ni e-mail en clair en base
    const rule = { scope: 'check-securite-lib', limit: 2, windowSeconds: 3600 };
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
    const email = `jean.${randomUUID().slice(0, 6)}@exemple.fr`;
    await rateLimitReset(rule, [email, ip]);
    assert.equal((await rateLimitTake(rule, [email, ip])).ok, true);
    assert.equal((await rateLimitTake(rule, [email, ip])).ok, true);
    const third = await rateLimitTake(rule, [email, ip]);
    assert.equal(third.ok, false);
    assert.ok(third.retryAfterSeconds > 0);
    assert.equal((await rateLimitPeek(rule, [email, ip])).ok, false);
    assert.equal((await rateLimitTake(rule, [email, '203.0.113.250'])).ok, true, 'une autre adresse a son propre compteur');
    const stored = await admin.from('rate_limits').select('key').like('key', 'check-securite-lib:%');
    assert.ok((stored.data?.length ?? 0) >= 1);
    for (const row of stored.data ?? []) {
      assert.ok(!row.key.includes(ip) && !row.key.includes(email) && !row.key.includes('exemple'), 'aucune donnée personnelle en clair');
      assert.match(row.key, /^check-securite-lib:[0-9a-f]{32}$/);
    }
    assert.notEqual(hashIdentity('a'), hashIdentity('b'));
    assert.equal(rateKey('s', 'a', 'b'), rateKey('s', 'a', 'b'));
    ok('bibliothèque : clés hachées (jamais d’adresse IP ni d’e-mail en clair), un compteur par identité');
    await admin.from('rate_limits').delete().like('key', 'check-securite-lib:%');

    // panne de la base : on choisit de laisser passer (ventes) ou de refuser (sécurité)
    const broken = { scope: 'x'.repeat(300), limit: 5, windowSeconds: 60 };
    const open = await rateLimitTake(broken, 'a', { failOpen: true });
    const closed = await rateLimitTake(broken, 'a', { failOpen: false });
    assert.equal(open.ok, true);
    assert.equal(open.degraded, true);
    assert.equal(closed.ok, false);
    assert.equal(closed.degraded, true);
    ok('si la base ne répond pas : « laisser passer » pour les commandes, « refuser » pour la connexion');

    // seul le serveur peut appeler
    const anon = createClient<Database>(url, anonKey, opts);
    for (const call of [
      anon.rpc('rate_limit_take', { p_key: 'x', p_limit: 1, p_window_seconds: 1, p_cost: 1 }),
      anon.rpc('rate_limit_peek', { p_key: 'x', p_limit: 1, p_window_seconds: 1 }),
      anon.rpc('rate_limit_reset', { p_key: 'x' }),
      anon.rpc('security_housekeeping', { p_audit_days: 400 }),
    ]) assert.ok((await call).error, 'un navigateur ne peut pas appeler');
    const read = await anon.from('rate_limits').select('*').limit(1);
    assert.equal(read.data?.length ?? 0, 0);
    ok('compteurs et fonctions de ménage : inaccessibles depuis un navigateur');

    // ménage : audit conservé selon la durée, compteurs périmés effacés
    const old = key('vieux');
    await admin.from('rate_limits').insert({ key: old, window_start: new Date(Date.now() - 3 * 86_400_000).toISOString(), hits: 5 });
    const marker = `check-securite-${randomUUID()}`;
    await admin.from('audit_log').insert({ action: marker, created_at: new Date(Date.now() - 500 * 86_400_000).toISOString() });
    const house = await admin.rpc('security_housekeeping', { p_audit_days: 400 });
    assert.ok(!house.error, house.error?.message);
    assert.ok((house.data?.[0]?.rate_limits_deleted ?? 0) >= 1);
    assert.ok((house.data?.[0]?.audit_deleted ?? 0) >= 1);
    const left = await admin.from('audit_log').select('id').eq('action', marker);
    assert.equal(left.data?.length ?? 0, 0);
    ok('ménage RGPD : compteurs de plus de 2 jours et journal de plus de 400 jours supprimés');
  } finally {
    for (const k of keys) await admin.from('rate_limits').delete().eq('key', k);
    await admin.from('rate_limits').delete().like('key', 'check-securite-lib:%');
  }
}

/* ------------------------------------------------------------------ double authentification réelle */

function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of input.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((b) => parseInt(b, 2)));
}

/** Code TOTP (RFC 6238) : HMAC-SHA1, 6 chiffres, pas de 30 s : celui qu'afficherait une application d'authentification. */
function totp(secret: string, atMs = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(atMs / 30_000)));
  const hmac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0xf;
  const value = ((hmac[offset]! & 0x7f) << 24) | (hmac[offset + 1]! << 16) | (hmac[offset + 2]! << 8) | hmac[offset + 3]!;
  return String(value % 1_000_000).padStart(6, '0');
}

function sessionCookie(session: Session, name = snackCookie('demo')): string {
  // comme le site : seulement les jetons, dans le cookie de l'espace concerné
  const value = 'base64-' + Buffer.from(JSON.stringify({ ...session, user: undefined })).toString('base64url');
  const chunks = value.match(/.{1,3180}/g)!;
  return chunks.length === 1 ? `${name}=${value}` : chunks.map((c, i) => `${name}.${i}=${c}`).join('; ');
}

const aalOf = (session: Session) => (JSON.parse(Buffer.from(session.access_token.split('.')[1]!, 'base64url').toString()) as { aal: string }).aal;

async function serverUp(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/api/service/demo`, { signal: AbortSignal.timeout(8000) });
    return res.status === 200;
  } catch {
    return false;
  }
}

async function http(path: string, init: RequestInit & { cookie?: string; timeout?: number } = {}) {
  const { cookie, timeout, headers, ...rest } = init;
  return fetch(`${BASE}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(timeout ?? 90_000), ...rest, headers: { ...(headers as Record<string, string>), ...(cookie ? { cookie } : {}) } });
}

async function mfaFlow(up: boolean) {
  console.log('Double authentification (TOTP) de bout en bout');
  const email = `check-mfa-${randomUUID().slice(0, 8)}@winorder.test`;
  const password = 'Verif1234!securite';
  const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ok(!error && created.user, error?.message);
  const userId = created.user.id;
  const { data: demo } = await admin.from('tenants').select('id').eq('slug', 'demo').single();
  await admin.from('tenant_members').insert({ tenant_id: demo!.id, user_id: userId, role: 'manager' });

  try {
    const client = () => createClient<Database>(url, anonKey, opts);
    const c1 = client();
    const login = await c1.auth.signInWithPassword({ email, password });
    assert.ok(!login.error && login.data.session);
    assert.equal(aalOf(login.data.session), 'aal1');
    ok('connexion par mot de passe seul : niveau aal1');

    // inscription : le QR code et la clé existent, rien n'est actif tant que le code n'est pas validé
    const enroll = await c1.auth.mfa.enroll({ factorType: 'totp', issuer: 'Winorder', friendlyName: 'Test 1' });
    assert.ok(!enroll.error && enroll.data, enroll.error?.message);
    assert.ok(enroll.data.totp.qr_code.startsWith('data:image/svg+xml'));
    assert.match(enroll.data.totp.secret, /^[A-Z2-7]+$/);
    const before = await admin.auth.admin.getUserById(userId);
    assert.equal((before.data.user?.factors ?? []).filter((f) => f.status === 'verified').length, 0);
    ok('inscription : QR code et clé fournis ; le facteur n’est pas actif tant qu’aucun code n’est validé');

    // un faux code est refusé
    const wrong = await c1.auth.mfa.challengeAndVerify({ factorId: enroll.data.id, code: '000000' === totp(enroll.data.totp.secret) ? '111111' : '000000' });
    assert.ok(wrong.error, 'faux code refusé');
    // le bon code active le facteur et passe la session en aal2
    const good = await c1.auth.mfa.challengeAndVerify({ factorId: enroll.data.id, code: totp(enroll.data.totp.secret) });
    assert.ok(!good.error, good.error?.message);
    const s2 = (await c1.auth.getSession()).data.session!;
    assert.equal(aalOf(s2), 'aal2');
    const after = await admin.auth.admin.getUserById(userId);
    assert.equal((after.data.user?.factors ?? []).filter((f) => f.status === 'verified' && f.factor_type === 'totp').length, 1);
    ok('un faux code est refusé ; le bon code active le facteur et fait passer la session en aal2');

    // une NOUVELLE connexion repart en aal1 : le mot de passe seul ne suffit plus
    const c2 = client();
    const relogin = await c2.auth.signInWithPassword({ email, password });
    assert.ok(!relogin.error && relogin.data.session);
    assert.equal(aalOf(relogin.data.session), 'aal1');
    const verifiedInUser = (relogin.data.user.factors ?? []).some((f) => f.status === 'verified');
    assert.equal(verifiedInUser, true, 'la connexion signale que le compte a un facteur validé');
    ok('nouvelle connexion : retour en aal1, et le compte est signalé comme protégé par un code');

    // retirer l'appareil exige le code (aal2)
    const unenrollWeak = await c2.auth.mfa.unenroll({ factorId: enroll.data.id });
    assert.ok(unenrollWeak.error, 'retrait refusé avec le mot de passe seul');
    ok('retirer l’appareil avec le mot de passe seul est refusé (il faut valider le code)');

    // de bout en bout sur le serveur Next : la session « mot de passe seul » ne passe pas, la session « code validé » passe
    if (!up) skip('contrôle de session sur les pages et exports', 'serveur de développement injoignable');
    else {
      const weak = sessionCookie(relogin.data.session);
      const page = await http('/admin/demo/orders', { cookie: weak });
      const body = await page.text();
      const redirected = (page.status >= 300 && page.status < 400 && (page.headers.get('location') ?? '').includes('/auth/mfa')) || (/\/auth\/mfa/.test(body) && /NEXT_REDIRECT/.test(body));
      assert.ok(redirected, `page admin sans code : redirigée vers /auth/mfa (statut ${page.status})`);
      const exp = await http('/admin/demo/orders/export', { cookie: weak });
      assert.notEqual(exp.status, 200, 'export refusé sans code');
      assert.ok(!(await exp.text()).includes('Client'), 'aucune donnée exportée sans code');
      ok('serveur : sans code validé, la page admin redirige vers /auth/mfa et l’export de commandes est refusé');

      const strong = sessionCookie((await c1.auth.getSession()).data.session!);
      const page2 = await http('/admin/demo/orders', { cookie: strong });
      const body2 = await page2.text();
      assert.equal(page2.status, 200, `page admin avec code : statut ${page2.status}`);
      assert.ok(!/NEXT_REDIRECT/.test(body2), 'pas de redirection avec un code validé');
      const exp2 = await http('/admin/demo/orders/export', { cookie: strong });
      assert.equal(exp2.status, 200, 'export autorisé avec code validé');
      ok('serveur : avec le code validé (aal2), la page admin et l’export fonctionnent');

      const mfaPage = await http('/auth/mfa', { cookie: weak });
      const mfaBody = await mfaPage.text();
      assert.equal(mfaPage.status, 200);
      assert.ok(/Double authentification/.test(mfaBody), `titre de la page de code absent (${mfaBody.length} octets : ${mfaBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 200)})`);
      assert.ok(/autocomplete="one-time-code"/i.test(mfaBody), `champ du code absent : ${(mfaBody.match(/<input[^>]*>/g) ?? []).join(' ').slice(0, 300)}`);
      ok('serveur : la page « code à 6 chiffres » s’affiche pour une session sans code');
    }

    // secours opérateur : retirer les appareils d'un compte (API d'administration, journalisée par l'action)
    const list = await admin.auth.admin.mfa.listFactors({ userId });
    assert.equal(list.data?.factors.length, 1);
    const del = await admin.auth.admin.mfa.deleteFactor({ id: list.data!.factors[0]!.id, userId });
    assert.ok(!del.error, del.error?.message);
    const c3 = client();
    const l3 = await c3.auth.signInWithPassword({ email, password });
    assert.equal((l3.data.user?.factors ?? []).filter((f) => f.status === 'verified').length, 0);
    ok('secours : l’opérateur retire les appareils d’un compte, qui se reconnecte alors avec son mot de passe');

    // un compte peut avoir un second appareil ; le retrait avec code fonctionne
    const e2 = await c3.auth.mfa.enroll({ factorType: 'totp', issuer: 'Winorder', friendlyName: 'Test 2' });
    await c3.auth.mfa.challengeAndVerify({ factorId: e2.data!.id, code: totp(e2.data!.totp.secret) });
    const un = await c3.auth.mfa.unenroll({ factorId: e2.data!.id });
    assert.ok(!un.error, un.error?.message);
    ok('avec le code validé, le retrait de l’appareil fonctionne');
  } finally {
    await admin.from('tenant_members').delete().eq('user_id', userId);
    await admin.auth.admin.deleteUser(userId);
    await admin.from('audit_log').delete().eq('actor_email', email);
  }
}

/* ------------------------------------------------------------------ plusieurs comptes dans le même navigateur */

function spaces() {
  console.log('Comptes séparés : Winorder et chaque restaurant dans le même navigateur');
  assert.equal(spaceFor('/console/restaurants/demo'), 'winorder');
  for (const p of ['/admin/demo', '/admin/demo/orders', '/service/demo', '/support/demo']) assert.equal(spaceFor(p), 'snack:demo');
  assert.equal(spaceFor('/account', 'demo'), 'snack:demo');
  assert.equal(spaceFor('/console', 'demo'), 'winorder', 'le chemin passe avant le paramètre');
  assert.equal(spaceFor('/auth/reset', 'demo'), 'reinit');
  for (const bad of ['../x', 'A B', 'x;y', '', 'x'.repeat(61)]) assert.equal(spaceFor('/login', bad), 'auto');
  assert.equal(parseSpace('snack:demo'), 'snack:demo');
  assert.equal(parseSpace('auto'), 'auto', 'les pages communes ne sont pas un restaurant nommé « auto »');
  assert.equal(parseSpace(spaceFor('/auth/mfa')), 'auto');
  assert.equal(parseSpace('snack:..'), 'auto');
  assert.equal(withSpace('/account?mfa=required', 'snack:demo'), '/account?mfa=required&espace=demo');
  ok('chaque page sait à quel espace elle appartient ; un paramètre inventé est ignoré');

  const both = [`${WINORDER_COOKIE}.0`, snackCookie('demo'), snackCookie('autre'), 'wo-lang'];
  assert.equal(cookieFor('winorder', both), WINORDER_COOKIE);
  assert.equal(cookieFor('snack:demo', both), snackCookie('demo'));
  assert.equal(cookieFor('snack:sans-connexion', both), WINORDER_COOKIE, 'Winorder peut configurer un restaurant');
  assert.equal(cookieFor('winorder', [snackCookie('demo')]), WINORDER_COOKIE, 'la console n’emprunte jamais la connexion d’un restaurant');
  assert.equal(cookieFor('snack:autre', [snackCookie('demo')]), snackCookie('autre'), 'un restaurant n’emprunte jamais la connexion d’un autre');
  assert.equal(cookieFor('reinit', both), RESET_COOKIE);
  assert.deepEqual(sessionNames(['wo-snack-demo.0', 'wo-snack-demo.1', 'wo-lang', 'sb-x-auth-token']), ['wo-snack-demo']);
  ok('la console et chaque restaurant utilisent leur propre connexion, sans jamais se la prêter entre restaurants');

  const manager = (slug: string) => ({ slug, role: 'manager' as const });
  assert.deepEqual(loginTargets({ operator: true, snacks: [], next: '/admin' }), { cookies: [WINORDER_COOKIE], next: '/console', space: 'winorder' });
  assert.equal(loginTargets({ operator: true, snacks: [], next: '/admin?espace=compte' }).next, '/console');
  assert.equal(loginTargets({ operator: true, snacks: [], next: '/admin/demo' }).next, '/admin/demo');
  assert.deepEqual(loginTargets({ operator: false, snacks: [manager('demo')], next: '/console' }), { cookies: [snackCookie('demo')], next: '/admin/demo', space: 'snack:demo' });
  assert.equal(loginTargets({ operator: false, snacks: [{ slug: 'demo', role: 'staff' }], next: '/admin' }).next, '/service/demo');
  const two = loginTargets({ operator: false, snacks: [manager('a'), manager('b')], next: '/admin' });
  assert.deepEqual(two.cookies, [ACCOUNT_COOKIE, snackCookie('a'), snackCookie('b')]);
  assert.deepEqual(loginTargets({ operator: false, snacks: [manager('a'), manager('b')], next: '/admin/b/orders' }).cookies, [snackCookie('b')]);
  const many = loginTargets({ operator: false, snacks: Array.from({ length: 30 }, (_, i) => manager(`s${i}`)), next: '/admin' });
  assert.equal(many.cookies.length, 8, 'plafond : les cookies ne doivent pas bloquer le serveur');
  ok('à la connexion, chaque compte ouvre son propre espace, sans toucher aux autres');
}

/* ------------------------------------------------------------------ isolation et droits */

async function isolation() {
  console.log('Isolation et droits : tables, stockage, réglages');
  const anon = createClient<Database>(url, anonKey, opts);
  const manager = createClient<Database>(url, anonKey, opts);
  const login = await manager.auth.signInWithPassword({ email: 'gerant@demo.test', password: 'Demo1234!snack' });
  assert.ok(!login.error);

  // toutes les tables : seul un visiteur lit la carte des snacks en ligne ; rien d'autre
  const types = read('src/lib/supabase/database.types.ts');
  const publicBlock = types.slice(types.indexOf('"public": {'), types.indexOf('Views:', types.indexOf('"public": {')));
  const tables = [...publicBlock.matchAll(/"([a-z_]+)": \{\s*Row:/g)].map((m) => m[1]!);
  assert.ok(tables.length >= 30, `tables détectées : ${tables.length}`);
  // tenant_legal : les mentions légales d'un snack EN LIGNE sont publiques par nature (la politique de la base limite la lecture aux snacks en ligne ; vérifié dans check-legal.ts)
  const PUBLIC_READ = new Set(['tenants', 'categories', 'products', 'option_groups', 'options', 'product_option_groups', 'tenant_legal']);
  for (const t of tables) {
    const res = await anon.from(t as never).select('*').limit(1);
    const rows = res.error ? 0 : ((res.data as unknown[] | null)?.length ?? 0);
    if (!PUBLIC_READ.has(t)) assert.equal(rows, 0, `un visiteur lit « ${t} »`);
  }
  ok(`${tables.length} tables : un visiteur ne lit que la carte des restaurants en ligne (${[...PUBLIC_READ].join(', ')})`);

  // tables réservées au serveur : ni lecture ni écriture depuis le navigateur d'un gérant
  const SERVER_ONLY = ['rate_limits', 'audit_log', 'platform_admins', 'platform_settings', 'tenant_payments', 'tenant_billing', 'billing_payments', 'contracts', 'platform_company', 'blocked_clients', 'promo_codes', 'support_tickets', 'support_messages', 'demo_requests', 'announcements', 'email_outbox', 'notification_preferences'];
  for (const t of SERVER_ONLY.filter((x) => tables.includes(x))) {
    const read = await manager.from(t as never).select('*').limit(1);
    assert.equal(read.error ? 0 : ((read.data as unknown[] | null)?.length ?? 0), 0, `gérant lit ${t}`);
    const write = await manager.from(t as never).insert({} as never);
    assert.ok(write.error, `gérant écrit dans ${t}`);
  }
  ok('tables réservées au serveur : illisibles et non inscriptibles depuis le navigateur d’un gérant');

  // un gérant ne change pas ses propres règles de sécurité
  const policy = await manager.from('tenants').update({ mfa_policy: 'off' }).eq('slug', 'demo').select('id');
  assert.equal(policy.data?.length ?? 0, 0);
  const grant = await manager.from('platform_admins').insert({ user_id: login.data.user!.id });
  assert.ok(grant.error, 'un gérant ne peut pas se nommer opérateur');
  ok('un gérant ne peut ni modifier la politique de sécurité du restaurant ni se nommer opérateur');

  // stockage : pas de liste, pas d'envoi direct depuis un navigateur (les envois passent par le serveur, qui vérifie le fichier)
  const listing = await anon.storage.from('tenant-assets').list('', { limit: 5 });
  assert.equal(listing.data?.length ?? 0, 0, 'un visiteur ne peut pas lister le stockage');
  const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' });
  const tenantId = (await admin.from('tenants').select('id').eq('slug', 'demo').single()).data!.id;
  const upAnon = await anon.storage.from('tenant-assets').upload(`${tenantId}/check-anon.png`, png);
  assert.ok(upAnon.error, 'envoi direct refusé (visiteur)');
  const upManager = await manager.storage.from('tenant-assets').upload(`${tenantId}/check-manager.png`, png);
  assert.ok(upManager.error, 'envoi direct refusé (gérant)');
  const delManager = await manager.storage.from('tenant-assets').remove([`${tenantId}/anything.png`]);
  assert.equal(delManager.data?.length ?? 0, 0);
  ok('stockage des images : pas de liste, pas d’envoi ni de suppression directs depuis un navigateur');

  // le serveur n'accepte pas n'importe quel fichier d'image (octets réels vérifiés) : règle lue dans le code d'envoi
  const upload = read('src/app/actions/admin/catalog.ts');
  assert.ok(/isJpeg|isPng|isWebp/.test(upload) && /Ce fichier n’est pas une vraie image/.test(upload), 'octets du fichier vérifiés');
  assert.ok(!/image\/svg/.test(upload), 'SVG refusé (peut contenir des scripts)');
  ok('envoi d’images par le serveur : type réel vérifié, SVG refusé');
}

/* ------------------------------------------------------------------ routes publiques et en-têtes réels */

async function publicRoutes(up: boolean) {
  console.log('Routes publiques et en-têtes réels');
  if (!up) {
    skip('webhook Stripe, cron, suivi de commande, rapports CSP, en-têtes', 'serveur de développement injoignable');
    return;
  }

  // webhook Stripe : signature invalide ou absente refusée
  const body = JSON.stringify({ id: 'evt_test', type: 'payment_intent.succeeded', data: { object: { metadata: { order_id: randomUUID() } } } });
  const bad = await http('/api/stripe/webhook', { method: 'POST', body, headers: { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=deadbeef' } });
  assert.equal(bad.status, 400);
  const none = await http('/api/stripe/webhook', { method: 'POST', body, headers: { 'content-type': 'application/json' } });
  assert.equal(none.status, 400);
  const get = await http('/api/stripe/webhook');
  assert.equal(get.status, 405);
  ok('webhook Stripe : signature invalide ou absente refusée (400), aucune méthode GET');

  // tâche planifiée : secret obligatoire
  assert.equal((await http('/api/cron/daily')).status, 401);
  assert.equal((await http('/api/cron/daily', { headers: { authorization: 'Bearer pas-le-bon-secret' } })).status, 401);
  ok('tâche planifiée : sans le bon secret, refusée (401)');

  // jetons de suivi : impossible à deviner
  assert.equal((await http(`/api/orders/${randomUUID()}`)).status, 404);
  assert.equal((await http('/api/orders/pas-un-jeton')).status, 404);
  assert.equal((await http('/api/service/snack-qui-n-existe-pas')).status, 404);
  ok('suivi de commande : un jeton inconnu ou mal formé ne renvoie rien (404)');

  // zones privées sans session
  for (const path of ['/admin/demo', '/console', '/service/demo', '/account', '/admin/demo/orders/export', '/console/security']) {
    const res = await http(path);
    assert.ok(res.status === 307 || res.status === 401 || res.status === 403 || res.status === 404, `${path} sans session : ${res.status}`);
    if (res.status === 307) assert.ok((res.headers.get('location') ?? '').includes('/login'), `${path} → connexion`);
  }
  ok('zones privées sans session : redirigées vers la connexion (jamais de contenu)');

  // rapports CSP
  const sig = `check-securite-${randomUUID().slice(0, 8)}`;
  const report = { 'csp-report': { 'document-uri': 'http://localhost:3210/fr/demo?token=SECRET', 'effective-directive': sig, 'blocked-uri': 'https://evil.example/x.js?secret=1', disposition: 'report' } };
  const r1 = await http('/api/csp-report', { method: 'POST', body: JSON.stringify(report), headers: { 'content-type': 'application/csp-report' } });
  assert.equal(r1.status, 204);
  assert.equal((await http('/api/csp-report', { method: 'POST', body: '<html>', headers: { 'content-type': 'text/html' } })).status, 415);
  assert.equal((await http('/api/csp-report', { method: 'POST', body: 'x'.repeat(20_000), headers: { 'content-type': 'application/json' } })).status, 413);
  assert.equal((await http('/api/csp-report', { method: 'POST', body: '{pas du json', headers: { 'content-type': 'application/json' } })).status, 400);
  await http('/api/csp-report', { method: 'POST', body: JSON.stringify(report), headers: { 'content-type': 'application/csp-report' } });
  const logged = await admin.from('audit_log').select('details').eq('action', 'csp.violation').eq('details->>directive', sig);
  assert.equal(logged.data?.length, 1, 'une seule ligne par violation et par heure');
  const details = JSON.stringify(logged.data![0]!.details);
  assert.ok(!details.includes('SECRET') && !details.includes('secret=1') && !details.includes('token'), 'aucune requête ni jeton dans le journal');
  assert.ok(details.includes('https://evil.example'), 'l’origine bloquée est notée');
  await admin.from('audit_log').delete().eq('action', 'csp.violation').eq('details->>directive', sig);
  ok('rapports CSP : corps limité, JSON seulement, une ligne par violation et par heure, origine seule (jamais de requête ni de jeton)');

  // en-têtes réels
  for (const [path, privateZone] of [['/fr/demo', false], ['/login', true], ['/account', true], ['/auth/forgot', true]] as const) {
    const res = await http(path);
    const h = res.headers;
    const csp = h.get('content-security-policy') ?? '';
    assert.ok(csp.includes("default-src 'self'") && csp.includes('https://js.stripe.com'), `${path} : CSP`);
    assert.equal(h.get('x-content-type-options'), 'nosniff');
    assert.ok((h.get('referrer-policy') ?? '').length > 0);
    assert.ok((h.get('permissions-policy') ?? '').includes('camera=()'));
    assert.ok(h.get('content-security-policy-report-only'), `${path} : variante stricte observée`);
    if (privateZone) {
      assert.ok(csp.includes("frame-ancestors 'none'"), `${path} : cadres interdits`);
      assert.equal(h.get('x-frame-options'), 'DENY');
    } else assert.equal(h.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(h.get('x-powered-by'), null);
  }
  ok('en-têtes réels du serveur : CSP + variante stricte, nosniff, referrer, permissions, cadres (interdits sur les zones privées), pas de X-Powered-By');
}

async function main() {
  const up = await serverUp();
  if (!up) console.log(`(serveur de développement injoignable sur ${BASE} : les tests HTTP seront ignorés)\n`);
  pureRules();
  spaces();
  await rateLimits();
  await isolation();
  await mfaFlow(up);
  await publicRoutes(up);
  console.log(`\n${passed} vérifications de sécurité réussies${skipped ? `, ${skipped} ignorée(s)` : ''}.`);
}

main().catch((e) => {
  console.error('\nÉCHEC :', e instanceof Error ? e.message : e);
  process.exit(1);
});
