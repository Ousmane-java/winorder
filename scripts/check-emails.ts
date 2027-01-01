/**
 * Vérifications automatiques des e-mails du gérant (base LOCALE) : modèles sans injection, préférences,
 * déduplication, mode « log », envoi simulé (aucun vrai e-mail ne part), réessais, incidents, fuseaux horaires,
 * planificateur protégé, journal sans secret.
 * Lancer : npx tsx --conditions=react-server --env-file=.env.local scripts/check-emails.ts
 */
import './local-only';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';
import { buildFrom, maskEmail, parseEmail, sanitizeDisplayName } from '../src/lib/email/address';
import { isCronAuthorized, parseCronTest } from '../src/lib/email/cron-auth';
import { esc, safeUrl } from '../src/lib/email/escape';
import { notifyManagers, notifyTeamInvite } from '../src/lib/email/events';
import { detectIncidents, notificationDue, runEmailMaintenance, runScheduledMails, syncIncidents } from '../src/lib/email/jobs';
import { KINDS, OPTIONAL_KINDS, isEnabled, type EmailKind } from '../src/lib/email/kinds';
import { enqueueEmail, processOutbox, redactSecrets, requeueEmail, safePayload, sendSecretEmail } from '../src/lib/email/outbox';
import { sanitizeError } from '../src/lib/email/resend';
import { closureRemindersDue, digestsDue, localToInstant, morningDue, serviceWindow } from '../src/lib/email/schedule';
import { renderEmail, type EmailData } from '../src/lib/email/templates';
import { verifySvixSignature } from '../src/lib/email/webhook';
import type { OpeningHours } from '../src/lib/service';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const admin = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

let passed = 0;
const ok = (name: string) => {
  console.log(`  ✓ ${name}`);
  passed++;
};

const FAKE_KEY = 're_testSECRET1234567890abcdef';
const env = { EMAIL_MODE: process.env.EMAIL_MODE, RESEND_API_KEY: process.env.RESEND_API_KEY, EMAIL_FROM: process.env.EMAIL_FROM };
const modeLog = () => {
  process.env.EMAIL_MODE = 'log';
  delete process.env.RESEND_API_KEY;
};
const modeResend = () => {
  process.env.EMAIL_MODE = 'resend';
  process.env.RESEND_API_KEY = FAKE_KEY;
  process.env.EMAIL_FROM = 'Winorder <noreply@mail.winorder.test>';
};
const restoreEnv = () => {
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
};

const ALL_WEEK: OpeningHours = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['11:00', '23:00']]])) as OpeningHours;

/* ------------------------------------------------------------------ purs (sans base de données) */

const EVIL = '<script>alert(1)</script> "><img src=x onerror=alert(1)>';

function sampleData(kind: EmailKind): EmailData[EmailKind] {
  switch (kind) {
    case 'manager_invite':
      return { email: 'marie@example.test', link: 'https://winorder.test/auth/confirm?token_hash=abc&type=recovery', loginUrl: 'https://winorder.test/login', expiresInMinutes: 60 };
    case 'team_invite':
      return { role: 'staff', email: 'marie@example.test', loginUrl: 'https://winorder.test/login', invitedBy: EVIL };
    case 'password_reset_notice':
      return { loginUrl: 'https://winorder.test/login', byName: EVIL };
    case 'test':
      return { settingsUrl: 'https://winorder.test/admin/x/settings' };
    case 'screen_offline':
      return { minutes: 12, serviceUrl: 'https://winorder.test/service/x', reminder: 1, waiting: 3 };
    case 'screen_offline_platform':
      return { minutes: 12, phone: EVIL, consoleUrl: 'https://winorder.test/console/restaurants/x', reminder: 0 };
    case 'payment_blocked':
      return { reason: 'account_incomplete', settingsUrl: 'https://winorder.test/admin/x/settings' };
    case 'refund_failed':
      return { count: 2, ordersUrl: 'https://winorder.test/admin/x/orders' };
    case 'daily_digest':
      return { date: '2026-12-09', orders: 12, revenueCents: 18450, averageCents: 1537, onlineCents: 6000, counterCents: 12450, previousRevenueCents: 15000, top: [{ name: EVIL, qty: 7 }], ruptures: [EVIL], reportUrl: 'https://winorder.test/admin/x/reports' };
    case 'morning_ruptures':
      return { items: [EVIL, 'Frites'], total: 2, catalogUrl: 'https://winorder.test/admin/x/catalog' };
    case 'closure_reminder':
      return { when: 'starts', from: '2026-12-24', to: '2026-12-26', reason: EVIL, reopen: '2026-12-27', settingsUrl: 'https://winorder.test/admin/x/announcements' };
    case 'weekly_report':
      return { periodLabel: EVIL, reportUrl: 'https://winorder.test/admin/x/reports' };
    case 'monthly_invoice':
      return { monthLabel: 'décembre', amountCents: 4900, invoiceUrl: 'https://winorder.test/admin/x' };
    case 'support_reply':
      return { subject: EVIL, supportUrl: 'https://winorder.test/support/x' };
  }
}

function templates() {
  console.log('Modèles et adresses');
  for (const kind of Object.keys(KINDS) as EmailKind[]) {
    const subjects = new Set<string>();
    for (const locale of ['fr', 'en'] as const) {
      const r = renderEmail(kind, sampleData(kind) as never, { locale, tenantName: `Chez ${EVIL}`, settingsUrl: 'https://winorder.test/admin/x/settings' });
      assert.ok(r.subject.length > 3 && !/[\r\n]/.test(r.subject), `${kind}/${locale} : objet sur une ligne`);
      assert.ok(!/<(script|img)\b/i.test(r.html), `${kind}/${locale} : aucune balise injectée`);
      assert.ok(r.html.includes(`lang="${locale}"`) && r.html.includes('width=device-width') && r.html.includes('max-width:560px'), `${kind}/${locale} : HTML adapté au mobile`);
      assert.ok(r.text.length > 20 && !/<\/?(div|table|td|p|a)\b/.test(r.text), `${kind}/${locale} : version texte propre`);
      subjects.add(r.subject);
    }
    assert.equal(subjects.size, 2, `${kind} : objets FR et EN différents`);
  }
  ok('les 13 modèles, en FR et en EN : objet sur une ligne, HTML mobile, version texte, aucune balise injectée par un nom de restaurant, de produit ou de personne');

  const danger = renderEmail('daily_digest', sampleData('daily_digest') as never, { locale: 'fr', tenantName: 'Test', settingsUrl: 'javascript:alert(1)' });
  assert.ok(danger.html.includes('&lt;script&gt;'), 'le nom du produit est affiché, échappé');
  assert.ok(!danger.html.includes('javascript:'), 'un lien javascript: est supprimé');
  const badBtn = renderEmail('team_invite', { role: 'staff', email: 'a@example.test', loginUrl: 'javascript:alert(1)', invitedBy: null }, { locale: 'fr', tenantName: 'T' });
  assert.ok(!badBtn.html.includes('javascript:') && !badBtn.text.includes('javascript:'));
  assert.equal(esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('https://exemple.fr/a b'), null);
  assert.ok(safeUrl('https://exemple.fr/login'));
  ok('échappement HTML complet, liens javascript: et liens avec espaces refusés');

  const invite = renderEmail('team_invite', sampleData('team_invite') as never, { locale: 'fr', tenantName: 'Chez Momo' });
  assert.ok(!/mot de passe\s*:/i.test(invite.text), 'aucun mot de passe en clair dans l’invitation');
  ok('l’invitation ne contient jamais de mot de passe');

  for (const good of ['marie.dupont@gmail.com', 'a_b+tag@sub.exemple.fr', 'x1@exemple.io']) assert.ok(parseEmail(good), good);
  for (const bad of ['', 'a@b', 'a b@exemple.fr', 'a@exemple.fr\nBcc: x@y.fr', 'a@exemple.fr, b@exemple.fr', '<a@exemple.fr>', 'a@@exemple.fr', 'a..b@exemple.fr', '.a@exemple.fr', `${'a'.repeat(65)}@exemple.fr`, 'é@exemple.fr', 'a@-exemple.fr', 'a@exemple.123', 'Nom <a@exemple.fr>'])
    assert.equal(parseEmail(bad), null, JSON.stringify(bad));
  assert.equal(parseEmail('  Marie@Exemple.FR '), 'marie@exemple.fr');
  assert.equal(maskEmail('marie.dupont@gmail.com'), 'm***@gmail.com');
  ok('adresses : une seule adresse stricte, jamais de retour à la ligne, de virgule ni de nom ; masquage dans le journal');

  process.env.EMAIL_FROM = 'Winorder <noreply@mail.winorder.test>';
  const from = buildFrom(process.env.EMAIL_FROM, 'Chez "Momo" <evil@x.com>\r\nBcc: a@b.fr');
  assert.ok(from && !/[\r\n"]/.test(from) && from.indexOf('<') === from.lastIndexOf('<') && from.endsWith('<noreply@mail.winorder.test>') && from.includes('via Winorder'), from ?? 'null');
  assert.equal(buildFrom(process.env.EMAIL_FROM, null), 'Winorder <noreply@mail.winorder.test>');
  assert.equal(buildFrom('pas une adresse', 'X'), null);
  assert.equal(sanitizeDisplayName('<<>>'), 'Winorder');
  restoreEnv();
  ok('expéditeur « Nom du restaurant via Winorder » : nom nettoyé, adresse d’envoi toujours celle de la configuration');

  assert.equal(isEnabled('daily_digest', undefined), true);
  assert.equal(isEnabled('daily_digest', false), false);
  assert.equal(isEnabled('weekly_report', undefined), false);
  assert.equal(isEnabled('team_invite', false), true);
  assert.equal(isEnabled('password_reset_notice', false), true);
  assert.ok(OPTIONAL_KINDS.every((k) => !KINDS[k].mandatory && !KINDS[k].future) && !OPTIONAL_KINDS.includes('team_invite'));
  ok('préférences : les e-mails de compte ne sont pas désactivables, les autres suivent le choix puis la valeur par défaut');

  const p = safePayload({ role: 'staff', password: 'hunter2', nested: { Token: 'abc', fine: 'ok', apiKey: 'x' }, list: ['a', { authorization: 'Bearer x', ok: 1 }], leak: 'clé sk_live_abcdefghijklmnop et re_abcdefghijklmnopqrst', long: 'x'.repeat(2000) }) as Record<string, unknown>;
  const flat = JSON.stringify(p);
  assert.ok(!/hunter2|Bearer|apiKey|"Token"|authorization|sk_live_abc|re_abcdefgh/.test(flat), flat.slice(0, 200));
  assert.ok((p.long as string).length <= 500);
  assert.equal(redactSecrets('a whsec_AAAAAAAAAAAA b'), 'a [masqué] b');
  assert.ok(!sanitizeError(`erreur ${FAKE_KEY} Bearer abcdefghijkl`, [FAKE_KEY]).includes('SECRET'));
  ok('journal : les clés « mot de passe / jeton / clé API » et les valeurs qui ressemblent à une clé sont retirées');
}

function cron() {
  console.log('Planificateur protégé');
  const secret = 'un-secret-assez-long-123';
  assert.equal(isCronAuthorized(`Bearer ${secret}`, secret), true);
  assert.equal(isCronAuthorized(secret, secret), true);
  assert.equal(isCronAuthorized('Bearer mauvais-secret-123456', secret), false);
  assert.equal(isCronAuthorized('Bearer ' + secret + 'x', secret), false);
  assert.equal(isCronAuthorized('Bearer court', secret), false);
  assert.equal(isCronAuthorized(null, secret), false);
  assert.equal(isCronAuthorized('', secret), false);
  assert.equal(isCronAuthorized(`Bearer ${secret}`, undefined), false);
  assert.equal(isCronAuthorized('Bearer abc', 'abc'), false);
  ok('autorisation : bon secret accepté ; faux, vide, trop court, absent ou secret non configuré : refusé, sans erreur ni fuite de longueur');
  const t = parseCronTest(new URL('http://x/api?dry=1&now=2026-12-09T22:30:00Z'), { NODE_ENV: 'development' });
  assert.equal(t.dryRun, true);
  assert.equal(t.now?.toISOString(), '2026-12-09T22:30:00.000Z');
  const prod = parseCronTest(new URL('http://x/api?now=2026-12-09T22:30:00Z'), { NODE_ENV: 'production' });
  assert.equal(prod.now, undefined);
  assert.equal(parseCronTest(new URL('http://x/api?now=pas-une-date'), { NODE_ENV: 'development' }).now, undefined);
  ok('mode test : « dry » et « now » en développement ; l’heure simulée est ignorée en production');

  const secretKey = Buffer.from('0123456789abcdef0123456789abcdef');
  const whsec = `whsec_${secretKey.toString('base64')}`;
  const body = JSON.stringify({ type: 'email.bounced', data: { email_id: 'abc' } });
  const nowMs = Date.UTC(2026, 11, 9, 12, 0, 0);
  const ts = String(Math.floor(nowMs / 1000));
  const sig = `v1,${createHmac('sha256', secretKey).update(`msg_1.${ts}.${body}`).digest('base64')}`;
  const base = { rawBody: body, id: 'msg_1', timestamp: ts, signature: sig, secret: whsec, nowMs };
  assert.equal(verifySvixSignature(base), true);
  assert.equal(verifySvixSignature({ ...base, signature: `v1,AAAA ${sig}` }), true);
  assert.equal(verifySvixSignature({ ...base, rawBody: body + ' ' }), false);
  assert.equal(verifySvixSignature({ ...base, signature: 'v1,AAAA' }), false);
  assert.equal(verifySvixSignature({ ...base, nowMs: nowMs + 10 * 60_000 }), false);
  assert.equal(verifySvixSignature({ ...base, secret: undefined }), false);
  assert.equal(verifySvixSignature({ ...base, id: null }), false);
  ok('webhook des rebonds : signature valide acceptée ; corps modifié, signature fausse, message trop ancien ou secret absent : refusé');
}

function schedule() {
  console.log('Fuseaux horaires et calendrier');
  const w = serviceWindow(ALL_WEEK, 'Europe/Paris', '2026-12-09')!;
  assert.equal(w.opensAt.toISOString(), '2026-12-09T10:00:00.000Z');
  assert.equal(w.closesAt.toISOString(), '2026-12-09T22:00:00.000Z');
  assert.equal(serviceWindow(ALL_WEEK, 'Europe/Paris', '2026-07-08')!.closesAt.toISOString(), '2026-07-08T21:00:00.000Z');
  assert.equal(serviceWindow(ALL_WEEK, 'Europe/Paris', '2026-10-25')!.closesAt.toISOString(), '2026-10-25T22:00:00.000Z');
  assert.equal(serviceWindow(ALL_WEEK, 'Europe/Paris', '2026-03-29')!.closesAt.toISOString(), '2026-03-29T21:00:00.000Z');
  assert.equal(localToInstant('2026-12-09', 23 * 60, 'America/New_York').toISOString(), '2026-12-10T04:00:00.000Z');
  assert.equal(localToInstant('2026-12-09', 23 * 60, 'Pacific/Auckland').toISOString(), '2026-12-09T10:00:00.000Z');
  ok('heure de fermeture dans le fuseau du restaurant : hiver, été, passages à l’heure d’été et d’hiver, New York, Auckland');

  const at = (iso: string) => new Date(iso);
  assert.deepEqual(digestsDue(ALL_WEEK, [], 'Europe/Paris', at('2026-12-09T22:19:00Z')), []);
  assert.deepEqual(digestsDue(ALL_WEEK, [], 'Europe/Paris', at('2026-12-09T22:21:00Z')), ['2026-12-09']);
  assert.deepEqual(digestsDue(ALL_WEEK, [], 'Europe/Paris', at('2026-12-10T11:00:00Z')), []);
  assert.deepEqual(digestsDue(ALL_WEEK, [], 'Europe/Paris', at('2026-07-08T21:19:00Z')), []);
  assert.deepEqual(digestsDue(ALL_WEEK, [], 'Europe/Paris', at('2026-07-08T21:21:00Z')), ['2026-07-08']);
  assert.deepEqual(digestsDue(ALL_WEEK, [], 'America/New_York', at('2026-12-10T04:19:00Z')), []);
  assert.deepEqual(digestsDue(ALL_WEEK, [], 'America/New_York', at('2026-12-10T04:21:00Z')), ['2026-12-09']);
  assert.deepEqual(digestsDue(ALL_WEEK, [], 'Pacific/Auckland', at('2026-12-09T10:19:00Z')), []);
  assert.deepEqual(digestsDue(ALL_WEEK, [], 'Pacific/Auckland', at('2026-12-09T10:21:00Z')), ['2026-12-09']);
  ok('résumé du soir : envoyé 20 min après la fermeture, à l’heure locale de chaque restaurant (Paris, New York, Auckland), jamais plus de 12 h après');

  const night: OpeningHours = { fri: [['11:00', '01:00']] };
  assert.deepEqual(digestsDue(night, [], 'Europe/Paris', at('2026-12-04T23:59:00Z')), []);
  assert.deepEqual(digestsDue(night, [], 'Europe/Paris', at('2026-12-05T00:30:00Z')), ['2026-12-04']);
  ok('une soirée qui passe minuit : le résumé est celui du jour d’ouverture, envoyé après 1 h du matin');

  const closed = [{ from: '2026-12-09', to: '2026-12-09', reason: null }];
  assert.deepEqual(digestsDue(ALL_WEEK, closed, 'Europe/Paris', at('2026-12-09T22:30:00Z')), []);
  assert.equal(morningDue(ALL_WEEK, closed, 'Europe/Paris', at('2026-12-09T09:00:00Z')), null);
  ok('un jour de fermeture exceptionnelle : ni résumé ni rappel');

  assert.equal(morningDue(ALL_WEEK, [], 'Europe/Paris', at('2026-12-09T07:59:00Z')), null);
  assert.equal(morningDue(ALL_WEEK, [], 'Europe/Paris', at('2026-12-09T08:01:00Z')), '2026-12-09');
  assert.equal(morningDue(ALL_WEEK, [], 'Europe/Paris', at('2026-12-09T22:30:00Z')), null);
  ok('rappel du matin : à partir de 9 h locales, jamais après la fermeture');

  const c = [{ from: '2026-12-24', to: '2026-12-26', reason: { fr: 'Noël' } }];
  assert.deepEqual(closureRemindersDue(c, 'Europe/Paris', at('2026-12-23T16:59:00Z')), []);
  const starts = closureRemindersDue(c, 'Europe/Paris', at('2026-12-23T17:01:00Z'));
  assert.equal(starts.length, 1);
  assert.equal(starts[0]!.when, 'starts');
  assert.deepEqual(closureRemindersDue(c, 'Europe/Paris', at('2026-12-24T17:01:00Z')), []);
  const ends = closureRemindersDue(c, 'Europe/Paris', at('2026-12-25T17:01:00Z'));
  assert.equal(ends.length, 1);
  assert.equal(ends[0]!.when, 'ends');
  assert.equal(ends[0]!.reopen, '2026-12-27');
  const one = [{ from: '2026-12-24', to: '2026-12-24', reason: null }];
  assert.equal(closureRemindersDue(one, 'Europe/Paris', at('2026-12-23T17:01:00Z')).length, 1);
  assert.equal(closureRemindersDue(one, 'Europe/Paris', at('2026-12-23T17:01:00Z'))[0]!.when, 'starts');
  ok('fermeture exceptionnelle : rappel la veille du début et la veille de la fin (une seule fois pour un jour seul)');

  assert.deepEqual(detectIncidents([{ id: 'platform-paused' }, { id: 'screen-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }, { id: 'stripe-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }, { id: 'refund-cccccccc-cccc-4ccc-8ccc-cccccccccccc' }, { id: 'late-cccccccc-cccc-4ccc-8ccc-cccccccccccc' }, { id: 'screen-pas-un-uuid' }]).map((d) => d.kind).sort(), ['payment_blocked', 'refund_failed', 'screen_offline']);
  const t0 = new Date('2026-12-09T12:00:00Z');
  const min = (n: number) => new Date(t0.getTime() + n * 60_000);
  assert.equal(notificationDue('screen_offline', { openedAt: t0, lastNotifiedAt: null, notifiedCount: 0 }, min(4)), false);
  assert.equal(notificationDue('screen_offline', { openedAt: t0, lastNotifiedAt: null, notifiedCount: 0 }, min(5)), true);
  assert.equal(notificationDue('screen_offline', { openedAt: t0, lastNotifiedAt: null, notifiedCount: 0 }, t0, true), true);
  assert.equal(notificationDue('screen_offline', { openedAt: t0, lastNotifiedAt: min(5), notifiedCount: 1 }, min(14)), false);
  assert.equal(notificationDue('screen_offline', { openedAt: t0, lastNotifiedAt: min(5), notifiedCount: 1 }, min(15)), true);
  assert.equal(notificationDue('screen_offline', { openedAt: t0, lastNotifiedAt: min(300), notifiedCount: 4 }, min(9999)), false);
  assert.equal(notificationDue('refund_failed', { openedAt: t0, lastNotifiedAt: null, notifiedCount: 0 }, t0), true);
  assert.equal(notificationDue('refund_failed', { openedAt: t0, lastNotifiedAt: t0, notifiedCount: 1 }, min(9999)), false);
  ok('alertes : seules les alertes d’écran, de paiement et de remboursement sont retenues ; immédiat en plein service (sinon 5 min), rappels espacés et limités');
}

/* ------------------------------------------------------------------ avec la base de données */

type Call = { url: string; init: RequestInit };
function fakeFetch(plan: (() => Response)[], calls: Call[]): typeof fetch {
  let i = 0;
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const next = plan[Math.min(i++, plan.length - 1)]!;
    return next();
  }) as typeof fetch;
}
const json = (status: number, body: unknown) => () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function database() {
  console.log('File d’envoi, préférences, incidents (base locale)');
  const rand = randomBytes(4).toString('hex');
  const created: { userIds: string[]; tenantId: string | null; recipients: string[] } = { userIds: [], tenantId: null, recipients: [] };
  const mkUser = async (label: string) => {
    const email = `chk-mail-${label}-${rand}@example.test`;
    const res = await admin.auth.admin.createUser({ email, password: `Pw-${randomBytes(8).toString('hex')}!`, email_confirm: true });
    assert.ok(res.data.user, res.error?.message);
    created.userIds.push(res.data.user!.id);
    created.recipients.push(email);
    return { id: res.data.user!.id, email };
  };

  try {
    const m1 = await mkUser('m1');
    const m2 = await mkUser('m2');
    const staff = await mkUser('staff');
    const { data: tenant } = await admin.from('tenants').insert({ slug: `chk-mail-${rand}`, name: `Restaurant <b>Test</b> ${rand}`, status: 'live', is_demo: false, timezone: 'Europe/Paris', opening_hours: ALL_WEEK as never }).select('id, slug').single();
    assert.ok(tenant);
    created.tenantId = tenant.id;
    await admin.from('tenant_members').insert([
      { tenant_id: tenant.id, user_id: m1.id, role: 'manager' },
      { tenant_id: tenant.id, user_id: m2.id, role: 'manager' },
      { tenant_id: tenant.id, user_id: staff.id, role: 'staff' },
    ]);
    const rows = async (filter: { kind?: string; recipient?: string; status?: string } = {}) => {
      let q = admin.from('email_outbox').select('*').eq('tenant_id', tenant.id);
      if (filter.kind) q = q.eq('kind', filter.kind);
      if (filter.recipient) q = q.eq('recipient', filter.recipient);
      if (filter.status) q = q.eq('status', filter.status);
      return (await q.order('created_at')).data ?? [];
    };

    // ----- mode « log » : rien ne part
    modeLog();
    const noNet: typeof fetch = (async () => {
      throw new Error('le réseau ne doit pas être appelé en mode log');
    }) as typeof fetch;
    const r1 = await enqueueEmail({ kind: 'test', to: m1.email, tenantId: tenant.id, data: { settingsUrl: 'https://winorder.test/x' } }, { fetchImpl: noNet });
    assert.ok(r1.ok && r1.status === 'logged', JSON.stringify(r1));
    const [logged] = await rows({ kind: 'test' });
    assert.equal(logged!.status, 'logged');
    assert.ok(logged!.preview && logged!.subject && logged!.sent_at && logged!.recipient === m1.email);
    assert.ok(logged!.subject.includes('test'.slice(0, 2)) || logged!.subject.length > 3);
    ok('mode « log » : l’e-mail est enregistré dans le journal, aucun appel réseau');

    // ----- déduplication
    const d1 = await enqueueEmail({ kind: 'daily_digest', to: m1.email, tenantId: tenant.id, dedupeKey: 'chk-dedupe', data: sampleData('daily_digest') as EmailData['daily_digest'] });
    const d2 = await enqueueEmail({ kind: 'daily_digest', to: m1.email, tenantId: tenant.id, dedupeKey: 'chk-dedupe', data: sampleData('daily_digest') as EmailData['daily_digest'] });
    assert.ok(d1.ok);
    assert.deepEqual(d2, { ok: false, reason: 'duplicate' });
    assert.equal((await rows({ kind: 'daily_digest' })).length, 1);
    assert.deepEqual(await enqueueEmail({ kind: 'test', to: 'pas une adresse', tenantId: tenant.id, data: { settingsUrl: 'https://winorder.test/x' } }), { ok: false, reason: 'invalid_address' });
    ok('déduplication : la même clé ne donne jamais deux e-mails ; une adresse invalide n’est pas enregistrée');

    // ----- préférences
    await admin.from('notification_preferences').insert([
      { tenant_id: tenant.id, user_id: m2.id, kind: 'refund_failed', enabled: false },
      { tenant_id: tenant.id, user_id: m2.id, kind: 'team_invite', enabled: false },
    ]);
    const n1 = await notifyManagers({ tenantId: tenant.id, kind: 'refund_failed', data: { count: 1, ordersUrl: 'https://winorder.test/o' }, dedupe: (r) => `chk-pref:${r.userId}` });
    assert.equal(n1.queued, 1);
    assert.equal((await rows({ kind: 'refund_failed', recipient: m1.email })).length, 1);
    assert.equal((await rows({ kind: 'refund_failed', recipient: m2.email })).length, 0);
    assert.equal((await rows({ kind: 'refund_failed', recipient: staff.email })).length, 0);
    const inv = await notifyTeamInvite({ tenantId: tenant.id, to: m2.email, role: 'manager' });
    assert.ok(inv && inv.ok);
    const [invite] = await rows({ kind: 'team_invite', recipient: m2.email });
    assert.ok(invite && Object.keys(invite.payload as object).every((k) => ['role', 'email', 'loginUrl', 'invitedBy'].includes(k)));
    ok('préférences : un gérant qui a désactivé un e-mail ne le reçoit pas, l’équipe n’en reçoit aucun ; l’invitation part malgré tout (e-mail de compte)');

    // ----- envoi réel simulé (aucun vrai e-mail)
    modeResend();
    await admin.from('tenant_notification_settings').upsert({ tenant_id: tenant.id, contact_email: 'contact@snack-test.example.test' });
    const calls: Call[] = [];
    const okRes = await enqueueEmail({ kind: 'test', to: m1.email, tenantId: tenant.id, data: { settingsUrl: 'https://winorder.test/x' } }, { fetchImpl: fakeFetch([json(200, { id: 'resend-id-1' })], calls) });
    assert.ok(okRes.ok && okRes.status === 'sent', JSON.stringify(okRes));
    assert.equal(calls.length, 1);
    const sentBody = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>;
    assert.equal(calls[0]!.url, 'https://api.resend.com/emails');
    assert.ok(String(sentBody.from).includes('via Winorder') && String(sentBody.from).endsWith('<noreply@mail.winorder.test>'));
    assert.equal(sentBody.reply_to, 'contact@snack-test.example.test');
    assert.deepEqual(sentBody.to, [m1.email]);
    assert.ok(typeof sentBody.html === 'string' && typeof sentBody.text === 'string');
    const headers = calls[0]!.init.headers as Record<string, string>;
    assert.equal(headers['Idempotency-Key'], (okRes as { id: string }).id);
    const sentRows = await rows({ status: 'sent' });
    assert.equal(sentRows.length, 1);
    assert.equal(sentRows[0]!.provider_id, 'resend-id-1');
    ok('envoi simulé : « Nom du restaurant via Winorder », Reply-To = contact du restaurant, clé d’idempotence, identifiant du fournisseur conservé');

    // lien secret (invitation du gérant) : envoyé avec le lien, jamais gardé dans le journal, jamais relancé
    const secretCalls: Call[] = [];
    const secretData = { email: m1.email, link: 'https://winorder.test/auth/confirm?token_hash=JETON-SECRET-123456&type=recovery', loginUrl: 'https://winorder.test/login', expiresInMinutes: 60 };
    const stored = { ...secretData, link: 'https://winorder.test/auth/confirm?lien-non-enregistre' };
    const status = await sendSecretEmail({ kind: 'manager_invite', to: m1.email, tenantId: tenant.id, data: secretData, stored }, { fetchImpl: fakeFetch([json(200, { id: 'resend-secret-1' })], secretCalls) });
    assert.equal(status, 'sent');
    assert.ok(String(secretCalls[0]!.init.body).includes('JETON-SECRET-123456'), 'l’e-mail envoyé contient bien le lien');
    const [kept] = await rows({ kind: 'manager_invite', recipient: m1.email });
    assert.ok(kept && kept.status === 'sent' && kept.provider_id === 'resend-secret-1');
    assert.ok(!JSON.stringify(kept).includes('JETON-SECRET'), 'le journal ne contient jamais le jeton');
    const failed = await sendSecretEmail({ kind: 'manager_invite', to: m2.email, tenantId: tenant.id, data: secretData, stored }, { fetchImpl: fakeFetch([json(500, { message: 'panne' })], []) });
    assert.equal(failed, 'failed');
    const [lost] = await rows({ kind: 'manager_invite', recipient: m2.email });
    assert.equal(await requeueEmail(lost!.id), false, 'sans le lien, on ne relance pas : on refait une invitation');
    await admin.from('email_outbox').delete().in('id', [kept.id, lost!.id]);
    ok('invitation du gérant : envoyée avec son lien, qui n’est ni enregistré ni relancé');

    // échec temporaire → nouvel essai avec attente croissante
    const calls2: Call[] = [];
    const bad = await enqueueEmail({ kind: 'test', to: m2.email, tenantId: tenant.id, data: { settingsUrl: 'https://winorder.test/x' } }, { fetchImpl: fakeFetch([json(500, { message: `panne ${FAKE_KEY}` })], calls2) });
    assert.ok(bad.ok && bad.status === 'queued');
    const badId = (bad as { id: string }).id;
    let row = (await admin.from('email_outbox').select('*').eq('id', badId).single()).data!;
    assert.equal(row.attempts, 1);
    assert.ok(new Date(row.next_attempt_at).getTime() > Date.now() + 30_000 && new Date(row.next_attempt_at).getTime() < Date.now() + 120_000, 'première attente ≈ 1 min');
    assert.ok(row.last_error && !row.last_error.includes(FAKE_KEY), 'la clé n’apparaît pas dans l’erreur');
    await admin.from('email_outbox').update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() }).eq('id', badId);
    const calls3: Call[] = [];
    await processOutbox(50, { fetchImpl: fakeFetch([json(503, { message: 'indisponible' })], calls3) });
    row = (await admin.from('email_outbox').select('*').eq('id', badId).single()).data!;
    assert.equal(row.attempts, 2);
    assert.equal(row.status, 'queued');
    assert.ok(new Date(row.next_attempt_at).getTime() > Date.now() + 4 * 60_000, 'deuxième attente ≈ 5 min');
    // 6e tentative : on abandonne
    await admin.from('email_outbox').update({ attempts: 5, status: 'queued', next_attempt_at: new Date(Date.now() - 1000).toISOString() }).eq('id', badId);
    await processOutbox(50, { fetchImpl: fakeFetch([json(500, { message: 'toujours en panne' })], []) });
    row = (await admin.from('email_outbox').select('*').eq('id', badId).single()).data!;
    assert.equal(row.status, 'failed');
    assert.equal(row.attempts, 6);
    ok('échec temporaire (5xx) : nouvel essai après 1 puis 5 minutes, abandon visible après 6 tentatives, clé API jamais enregistrée');

    // échec définitif : pas de nouvel essai
    const perm = await enqueueEmail({ kind: 'test', to: staff.email, tenantId: tenant.id, data: { settingsUrl: 'https://winorder.test/x' } }, { fetchImpl: fakeFetch([json(422, { message: 'domaine non vérifié' })], []) });
    assert.ok(perm.ok && perm.status === 'failed');
    assert.equal((await admin.from('email_outbox').select('attempts').eq('id', (perm as { id: string }).id).single()).data!.attempts, 1);
    // réseau coupé avec la clé dans le message
    const net = await enqueueEmail({ kind: 'daily_digest', to: m1.email, tenantId: tenant.id, dedupeKey: 'chk-net', data: sampleData('daily_digest') as EmailData['daily_digest'] }, { fetchImpl: (async () => { throw new Error(`connexion refusée avec ${FAKE_KEY}`); }) as typeof fetch });
    assert.ok(net.ok && net.status === 'queued');
    // remise en file manuelle (opérateur) : seulement pour un e-mail échoué
    assert.equal(await requeueEmail((perm as { id: string }).id), true);
    assert.equal(await requeueEmail(badId.replace(/.$/, '0')), false);
    ok('échec définitif (422) : aucun nouvel essai ; réseau coupé : nouvel essai ; remise en file réservée aux e-mails échoués');
    modeLog();

    // ----- limites d'envoi
    const target = `chk-mail-limit-${rand}@example.test`;
    created.recipients.push(target);
    let last: Awaited<ReturnType<typeof enqueueEmail>> = { ok: false, reason: 'db_error' };
    for (let i = 0; i < 5; i++) last = await enqueueEmail({ kind: 'test', to: target, tenantId: tenant.id, data: { settingsUrl: 'https://winorder.test/x' } });
    assert.ok(last.ok);
    assert.deepEqual(await enqueueEmail({ kind: 'test', to: target, tenantId: tenant.id, data: { settingsUrl: 'https://winorder.test/x' } }), { ok: false, reason: 'rate_limited' });
    const limited = await rows({ recipient: target, status: 'cancelled' });
    assert.equal(limited.length, 1);
    assert.match(limited[0]!.last_error ?? '', /limite/);
    ok('limites : 5 e-mails de test par jour et par destinataire, le suivant est refusé et visible dans le journal');

    // ----- adresse bloquée (rebond, signalement)
    const blocked = `chk-mail-blocked-${rand}@example.test`;
    created.recipients.push(blocked);
    await admin.from('email_suppressions').insert({ email: blocked, reason: 'bounced' });
    const sup = await enqueueEmail({ kind: 'daily_digest', to: blocked, tenantId: tenant.id, dedupeKey: 'chk-blocked', data: sampleData('daily_digest') as EmailData['daily_digest'] }, { fetchImpl: noNet });
    assert.ok(sup.ok && sup.status === 'suppressed');
    ok('adresse qui a rebondi : plus aucun envoi, trace dans le journal');

    // ----- journal sans secret
    const sneaky = await enqueueEmail({ kind: 'test', to: m2.email, tenantId: tenant.id, data: { settingsUrl: 'https://winorder.test/x', password: 'hunter2-secret', token: 'tok_abcdef' } as never });
    assert.ok(sneaky.ok);
    const everything = JSON.stringify(await rows());
    assert.ok(!everything.includes(FAKE_KEY) && !everything.includes('hunter2-secret') && !everything.includes('tok_abcdef'), 'aucun secret dans le journal');
    ok('journal : après tous les envois, aucune clé API, mot de passe ni jeton n’a été enregistré');

    // ----- réservation sans double envoi
    const batch: string[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await enqueueEmail({ kind: 'morning_ruptures', to: m1.email, tenantId: tenant.id, dedupeKey: `chk-batch-${i}`, deliverNow: false, data: { items: ['A'], total: 1, catalogUrl: 'https://winorder.test/c' } });
      assert.ok(r.ok);
      batch.push((r as { id: string }).id);
    }
    // les 6 e-mails de rappel dépassent la limite par jour : on les ignore s'ils sont annulés
    const queuedNow = (await admin.from('email_outbox').select('id').in('id', batch).eq('status', 'queued')).data?.length ?? 0;
    const [a, b] = await Promise.all([processOutbox(10), processOutbox(10)]);
    const claimed = a.claimed + b.claimed;
    assert.ok(claimed >= queuedNow, 'tout ce qui est en attente est pris');
    const done = (await admin.from('email_outbox').select('attempts, status').in('id', batch).eq('status', 'logged')).data ?? [];
    assert.ok(done.every((r) => r.attempts === 1), 'aucun e-mail envoyé deux fois');
    ok('deux planificateurs en même temps : chaque e-mail est pris et envoyé une seule fois');

    // ----- incidents d'alerte
    const T0 = new Date();
    const min = (n: number) => new Date(T0.getTime() + n * 60_000);
    const det = [{ tenantId: tenant.id, kind: 'screen_offline' as const }];
    const countKind = async (kind: string) => (await rows({ kind })).length;
    const before = await countKind('screen_offline');
    let acts = await syncIncidents({ detected: det, now: T0, tenantIds: [tenant.id], deps: { now: T0 } });
    assert.deepEqual(acts.map((x) => x.action), ['open']);
    assert.equal(await countKind('screen_offline'), before);
    acts = await syncIncidents({ detected: det, now: min(6), tenantIds: [tenant.id], deps: { now: min(6) } });
    assert.ok(acts.some((x) => x.action === 'notify' && x.number === 1));
    assert.equal(await countKind('screen_offline'), before + 2);
    await syncIncidents({ detected: det, now: min(6), tenantIds: [tenant.id], deps: { now: min(6) } });
    await syncIncidents({ detected: det, now: min(12), tenantIds: [tenant.id], deps: { now: min(12) } });
    assert.equal(await countKind('screen_offline'), before + 2);
    ok('écran éteint : un incident, aucun e-mail avant 5 min, puis un seul e-mail par gérant, jamais en double même si le planificateur repasse');
    acts = await syncIncidents({ detected: det, now: min(20), tenantIds: [tenant.id], deps: { now: min(20) } });
    assert.ok(acts.some((x) => x.action === 'notify' && x.number === 2));
    assert.equal(await countKind('screen_offline'), before + 4);
    acts = await syncIncidents({ detected: [], now: min(80), tenantIds: [tenant.id], deps: { now: min(80) } });
    assert.deepEqual(acts.map((x) => x.action), ['resolve']);
    acts = await syncIncidents({ detected: det, now: min(120), tenantIds: [tenant.id], deps: { now: min(120) } });
    assert.deepEqual(acts.map((x) => x.action), ['open']);
    await syncIncidents({ detected: det, now: min(126), tenantIds: [tenant.id], deps: { now: min(126) } });
    assert.equal(await countKind('screen_offline'), before + 6);
    const incidents = (await admin.from('alert_incidents').select('resolved_at').eq('tenant_id', tenant.id)).data ?? [];
    assert.equal(incidents.length, 2);
    assert.equal(incidents.filter((i) => i.resolved_at === null).length, 1);

    // ----- panne en plein service : immédiat, gérants ET opérateurs, avec les commandes en attente
    await syncIncidents({ detected: [], now: min(130), tenantIds: [tenant.id], deps: { now: min(130) } });
    await admin.from('tenants').update({ service_last_seen_at: new Date(min(197).getTime()).toISOString() }).eq('id', tenant.id);
    const beforeOps = await countKind('screen_offline_platform');
    const beforeMgr = await countKind('screen_offline');
    const urgent = await syncIncidents({ detected: det, now: min(200), tenantIds: [tenant.id], deps: { now: min(200) } });
    assert.deepEqual(urgent.map((x) => x.action), ['open', 'notify']);
    assert.equal(await countKind('screen_offline'), beforeMgr + 2);
    assert.ok((await countKind('screen_offline_platform')) > beforeOps, 'l’opérateur est prévenu aussi');
    ok('écran coupé en plein service : e-mail immédiat aux gérants et à l’opérateur');
    ok('rappel après 10 min si non résolu ; incident résolu quand l’alerte disparaît ; une nouvelle panne = un nouvel incident = un nouvel e-mail');

    // ----- e-mails programmés (soir, matin, fermetures) dans le fuseau du snack
    const scheduledCount = async (kind: string) => (await rows({ kind })).length;
    const dayOne = (() => {
      for (let d = Date.UTC(2026, 11, 9); ; d += 86_400_000) if (Math.floor(d / 86_400_000 / 3) === Math.floor((d + 86_400_000) / 86_400_000 / 3)) return new Date(d).toISOString().slice(0, 10);
    })();
    const nextDay = new Date(Date.parse(dayOne) + 86_400_000).toISOString().slice(0, 10);
    const planned0 = await runScheduledMails({ now: new Date(`${dayOne}T21:00:00Z`), tenantIds: [tenant.id], dryRun: true });
    assert.equal(planned0.filter((p) => p.kind === 'daily_digest').length, 0);
    const digestsBefore = await scheduledCount('daily_digest');
    const dry = await runScheduledMails({ now: new Date(`${dayOne}T22:30:00Z`), tenantIds: [tenant.id], dryRun: true });
    assert.equal(dry.filter((p) => p.kind === 'daily_digest').length, 2);
    assert.equal(await scheduledCount('daily_digest'), digestsBefore, 'le mode test n’enregistre rien');
    await runScheduledMails({ now: new Date(`${dayOne}T22:30:00Z`), tenantIds: [tenant.id], deps: { now: new Date(`${dayOne}T22:30:00Z`) } });
    assert.equal(await scheduledCount('daily_digest'), digestsBefore + 2);
    await runScheduledMails({ now: new Date(`${dayOne}T22:40:00Z`), tenantIds: [tenant.id], deps: { now: new Date(`${dayOne}T22:40:00Z`) } });
    assert.equal(await scheduledCount('daily_digest'), digestsBefore + 2, 'un seul résumé par gérant et par jour');
    const digest = (await rows({ kind: 'daily_digest' })).find((r) => r.dedupe_key?.endsWith(`:${dayOne}`));
    assert.ok(digest && /résumé du/i.test(digest.preview ?? ''), 'le résumé est rédigé en français avec la date du jour J');
    assert.ok(digest.payload && (digest.payload as { date?: string }).date === dayOne);
    ok('résumé du soir : rien avant la fermeture + 20 min, un seul e-mail par gérant et par jour, mode test sans effet');

    await admin.from('tenants').update({ timezone: 'America/New_York' }).eq('id', tenant.id);
    const ny = (iso: string) => runScheduledMails({ now: new Date(iso), tenantIds: [tenant.id], dryRun: true });
    const nyDay = new Date(Date.parse(dayOne) + 86_400_000).toISOString().slice(0, 10);
    assert.equal((await ny(`${nyDay}T04:00:00Z`)).filter((p) => p.kind === 'daily_digest').length, 0);
    assert.ok((await ny(`${nyDay}T04:30:00Z`)).some((p) => p.kind === 'daily_digest' && p.key.endsWith(`:${dayOne}`)), 'New York : le résumé du jour J part à 23 h 20 heure locale');
    await admin.from('tenants').update({ timezone: 'Europe/Paris' }).eq('id', tenant.id);
    ok('fuseau horaire : le même restaurant à New York reçoit son résumé selon SA fermeture, pas celle de Paris');

    const { data: cat } = await admin.from('categories').insert({ tenant_id: tenant.id, name: { fr: 'Test' } }).select('id').single();
    await admin.from('products').insert({ tenant_id: tenant.id, category_id: cat!.id, name: { fr: 'Frites <b>x</b>' }, price_cents: 300, is_available: false });
    const morningNow = new Date(`${dayOne}T08:30:00Z`);
    const morningBefore = await scheduledCount('morning_ruptures');
    await runScheduledMails({ now: morningNow, tenantIds: [tenant.id], deps: { now: morningNow } });
    assert.equal(await scheduledCount('morning_ruptures'), morningBefore + 2);
    const mail = (await rows({ kind: 'morning_ruptures' })).find((r) => r.dedupe_key?.startsWith('morning:'));
    assert.ok(mail && mail.preview?.includes('Frites'));
    const nextMorning = new Date(`${nextDay}T08:30:00Z`);
    await runScheduledMails({ now: nextMorning, tenantIds: [tenant.id], deps: { now: nextMorning } });
    assert.equal(await scheduledCount('morning_ruptures'), morningBefore + 2, 'même liste : pas de rappel le lendemain');
    await admin.from('products').insert({ tenant_id: tenant.id, category_id: cat!.id, name: { fr: 'Tiramisu' }, price_cents: 300, is_available: false });
    await runScheduledMails({ now: nextMorning, tenantIds: [tenant.id], deps: { now: nextMorning } });
    assert.equal(await scheduledCount('morning_ruptures'), morningBefore + 4, 'liste modifiée : nouveau rappel');
    ok('rappel du matin : un seul rappel tant que la liste des ruptures ne change pas, un nouveau dès qu’elle change');

    await admin.from('tenants').update({ closures: [{ from: '2026-12-24', to: '2026-12-26', reason: { fr: 'Noël' } }] as never }).eq('id', tenant.id);
    await admin.from('notification_preferences').insert({ tenant_id: tenant.id, user_id: m2.id, kind: 'closure_reminder', enabled: false });
    const closureBefore = await scheduledCount('closure_reminder');
    const eve = new Date('2026-12-23T17:30:00Z');
    await runScheduledMails({ now: eve, tenantIds: [tenant.id], deps: { now: eve } });
    assert.equal(await scheduledCount('closure_reminder'), closureBefore + 1, 'le gérant qui l’a désactivé ne le reçoit pas');
    await runScheduledMails({ now: eve, tenantIds: [tenant.id], deps: { now: eve } });
    assert.equal(await scheduledCount('closure_reminder'), closureBefore + 1);
    const lastDay = new Date('2026-12-25T17:30:00Z');
    await runScheduledMails({ now: lastDay, tenantIds: [tenant.id], deps: { now: lastDay } });
    assert.equal(await scheduledCount('closure_reminder'), closureBefore + 2);
    ok('fermeture exceptionnelle : rappel de début et de fin, respect des préférences, jamais en double');

    // ----- entretien : le journal ne garde pas les adresses plus de 90 jours
    const old = await admin.from('email_outbox').insert({ tenant_id: tenant.id, kind: 'test', recipient: m1.email, subject: 'ancien', status: 'logged', created_at: new Date(Date.now() - 100 * 86_400_000).toISOString() }).select('id').single();
    const recent = await admin.from('email_outbox').insert({ tenant_id: tenant.id, kind: 'test', recipient: m1.email, subject: 'récent', status: 'logged' }).select('id').single();
    const purged = await runEmailMaintenance();
    assert.ok(purged.purgedEmails >= 1);
    assert.equal((await admin.from('email_outbox').select('id').eq('id', old.data!.id)).data?.length, 0);
    assert.equal((await admin.from('email_outbox').select('id').eq('id', recent.data!.id)).data?.length, 1);
    ok('entretien : les e-mails de plus de 90 jours sont effacés du journal, les récents sont gardés');
  } finally {
    restoreEnv();
    for (const email of created.recipients) await admin.from('email_outbox').delete().eq('recipient', email);
    if (created.tenantId) {
      await admin.from('email_outbox').delete().eq('tenant_id', created.tenantId);
      await admin.from('products').delete().eq('tenant_id', created.tenantId);
      await admin.from('categories').delete().eq('tenant_id', created.tenantId);
      await admin.from('tenants').delete().eq('id', created.tenantId);
    }
    for (const email of created.recipients) await admin.from('email_suppressions').delete().eq('email', email);
    for (const id of created.userIds) await admin.auth.admin.deleteUser(id);
  }
}

async function main() {
  templates();
  cron();
  schedule();
  await database();
  console.log(`\n${passed} vérifications réussies.`);
}

main().catch((e) => {
  restoreEnv();
  console.error('\nÉCHEC :', e instanceof Error ? e.stack ?? e.message : e);
  process.exit(1);
});
