import 'server-only';
import { paymentsMode, onlineProvider } from '@/lib/payments/config';
import { runGoLiveChecks } from '@/lib/golive';
import { businessDate } from '@/lib/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { addDays } from './stats';

/**
 * Tout ce que la console de la plateforme (opérateur) lit : toutes les boutiques, jamais depuis un navigateur.
 *
 * Règle de séparation : la console sert à faire marcher la plateforme (état des snacks, pannes, abonnements, support).
 * Elle ne montre ni les commandes, ni les clients, ni les ventes d'un snack : rien de tout cela ne doit être chargé ici.
 */

const TZ = 'Europe/Paris';
const admin = () => createSupabaseAdminClient();
const num = (v: unknown) => Number(v ?? 0);

export type TenantSummary = {
  id: string;
  slug: string;
  name: string;
  status: string;
  isDemo: boolean;
  createdAt: string;
  orderingEnabled: boolean;
  payOnlineEnabled: boolean;
  members: number;
  stripeAccount: string | null;
  chargesEnabled: boolean;
  /** Snack de démonstration : le paiement en ligne est simulé. */
  simulatedPayment: boolean;
  feeBps: number;
  feeFixedCents: number;
  screenSeenAt: string | null;
  lastOrderAt: string | null;
  /** commission de la plateforme sur les paiements en ligne de la période (argent de Winorder, pas ventes du snack) */
  feeCents: number;
};

export type Window = { from: string; to: string };
export const windowDays = (days: number): Window => {
  const to = businessDate(new Date(), TZ);
  return { from: addDays(to, -(days - 1)), to };
};

/** Une ligne par boutique : son état, et la commission de Winorder sur la période (par défaut 30 jours). */
export async function loadTenantSummaries(win: Window = windowDays(30)): Promise<TenantSummary[]> {
  const [tenants, activity, pays, members] = await Promise.all([
    admin().from('tenants').select('id, slug, name, status, is_demo, created_at, ordering_enabled, pay_online_enabled, service_last_seen_at').order('created_at', { ascending: false }),
    admin().rpc('platform_tenant_activity', { p_from: win.from, p_to: win.to }),
    admin().from('tenant_payments').select('tenant_id, stripe_account_id, charges_enabled, platform_fee_bps, platform_fee_fixed_cents'),
    admin().from('tenant_members').select('tenant_id'),
  ]);
  const activityBy = new Map((activity.data ?? []).map((r) => [r.tenant_id, r]));
  const payBy = new Map((pays.data ?? []).map((r) => [r.tenant_id, r]));
  const memberCount = new Map<string, number>();
  for (const m of members.data ?? []) memberCount.set(m.tenant_id, (memberCount.get(m.tenant_id) ?? 0) + 1);

  return (tenants.data ?? []).map((t) => {
    const a = activityBy.get(t.id);
    const p = payBy.get(t.id);
    return {
      id: t.id,
      slug: t.slug,
      name: t.name,
      status: t.status,
      isDemo: t.is_demo,
      createdAt: t.created_at,
      orderingEnabled: t.ordering_enabled,
      payOnlineEnabled: t.pay_online_enabled,
      members: memberCount.get(t.id) ?? 0,
      stripeAccount: p?.stripe_account_id ?? null,
      chargesEnabled: p?.charges_enabled ?? false,
      simulatedPayment: onlineProvider(t.is_demo, Boolean(p?.charges_enabled)) === 'demo',
      feeBps: p?.platform_fee_bps ?? 0,
      feeFixedCents: p?.platform_fee_fixed_cents ?? 0,
      screenSeenAt: t.service_last_seen_at,
      lastOrderAt: a?.last_order_at ?? null,
      feeCents: num(a?.commission_cents),
    };
  });
}

/* ------------------------------------------------------------------ réglages de la plateforme */

export type PlatformSettings = { orderingPaused: boolean; message: string | null; updatedAt: string | null; updatedBy: string | null };

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const { data } = await admin().from('platform_settings').select('*').eq('id', true).maybeSingle();
  return { orderingPaused: data?.ordering_paused ?? false, message: data?.pause_message ?? null, updatedAt: data?.updated_at ?? null, updatedBy: data?.updated_by ?? null };
}

/* ------------------------------------------------------------------ utilisateurs */

export type PlatformUser = {
  id: string;
  email: string;
  createdAt: string;
  lastSignInAt: string | null;
  banned: boolean;
  isOperator: boolean;
  memberships: { tenant: string; slug: string; role: string }[];
};

export async function loadUsers(): Promise<PlatformUser[]> {
  const [list, members, ops] = await Promise.all([
    admin().auth.admin.listUsers({ perPage: 500 }),
    admin().from('tenant_members').select('user_id, role, tenants(name, slug)'),
    admin().from('platform_admins').select('user_id'),
  ]);
  const opSet = new Set((ops.data ?? []).map((o) => o.user_id));
  const byUser = new Map<string, PlatformUser['memberships']>();
  for (const m of members.data ?? []) {
    const t = m.tenants as unknown as { name: string; slug: string } | null;
    const arr = byUser.get(m.user_id) ?? [];
    arr.push({ tenant: t?.name ?? '—', slug: t?.slug ?? '', role: m.role });
    byUser.set(m.user_id, arr);
  }
  return (list.data.users ?? [])
    .map((u) => ({
      id: u.id,
      email: u.email ?? '(sans e-mail)',
      createdAt: u.created_at,
      lastSignInAt: u.last_sign_in_at ?? null,
      banned: Boolean(u.banned_until && new Date(u.banned_until).getTime() > Date.now()),
      isOperator: opSet.has(u.id),
      memberships: byUser.get(u.id) ?? [],
    }))
    .sort((a, b) => (b.lastSignInAt ?? '').localeCompare(a.lastSignInAt ?? ''));
}

/* ------------------------------------------------------------------ journal */

export type AuditRow = { id: string; at: string; actor: string | null; tenantSlug: string | null; action: string; details: Record<string, unknown> };

/** Actions sur des commandes que la console voit quand même : un remboursement échoué demande d'agir. */
const ORDER_INCIDENTS = ['order.refund_failed', 'order.customer_cancel_refund_failed'];

export async function loadAudit(opts: { tenant?: string; prefix?: string; limit?: number } = {}): Promise<AuditRow[]> {
  let q = admin().from('audit_log').select('*').order('created_at', { ascending: false }).limit(opts.limit ?? 200);
  // ce que le snack fait de ses commandes (annulations, encaissements) reste chez lui
  q = q.or(`action.not.like.order.*,action.in.(${ORDER_INCIDENTS.join(',')})`);
  if (opts.tenant) q = q.eq('tenant_slug', opts.tenant);
  if (opts.prefix) q = q.like('action', `${opts.prefix.replace(/[%_]/g, '')}%`);
  const { data } = await q;
  return (data ?? []).map((r) => ({
    id: r.id,
    at: r.created_at,
    actor: r.actor_email,
    tenantSlug: r.tenant_slug,
    action: r.action,
    details: (r.details && typeof r.details === 'object' && !Array.isArray(r.details) ? r.details : {}) as Record<string, unknown>,
  }));
}

/* ------------------------------------------------------------------ santé du système */

export type Check = { label: string; state: 'ok' | 'warn' | 'bad'; detail: string };

export async function runHealthChecks(): Promise<Check[]> {
  const checks: Check[] = [];
  const t0 = Date.now();
  const ping = await admin().from('platform_settings').select('id').limit(1);
  checks.push(
    ping.error
      ? { label: 'Base de données', state: 'bad', detail: 'Injoignable : ' + ping.error.message }
      : { label: 'Base de données', state: 'ok', detail: `Répond en ${Date.now() - t0} ms` },
  );

  const mode = paymentsMode();
  const prod = process.env.NODE_ENV === 'production';
  checks.push(
    mode === 'stripe'
      ? { label: 'Paiement en ligne', state: 'ok', detail: 'Stripe est configuré.' }
      : mode === 'demo'
        ? { label: 'Paiement en ligne', state: prod ? 'bad' : 'warn', detail: prod ? 'Mode DÉMONSTRATION actif sur un serveur de production : retirez PAYMENTS_MODE.' : 'Mode démonstration (fausse carte). Normal en local.' }
        : { label: 'Paiement en ligne', state: 'warn', detail: 'Non configuré : les clients paient au comptoir.' },
  );
  if (mode === 'stripe') {
    checks.push({ label: 'Clé publique Stripe', state: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ? 'ok' : 'bad', detail: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ? 'Présente.' : 'Manquante : la fenêtre de paiement ne s’affichera pas.' });
    checks.push({ label: 'Secret du webhook Stripe', state: process.env.STRIPE_WEBHOOK_SECRET ? 'ok' : 'bad', detail: process.env.STRIPE_WEBHOOK_SECRET ? 'Présent.' : 'Manquant : les paiements ne seront confirmés que par la page de retour.' });
    const { data: last } = await admin().from('audit_log').select('created_at').eq('action', 'stripe.webhook').order('created_at', { ascending: false }).limit(1).maybeSingle();
    checks.push({
      label: 'Dernier appel du webhook Stripe',
      state: last ? 'ok' : 'warn',
      detail: last ? new Date(last.created_at).toLocaleString('fr-FR') : 'Aucun appel reçu pour l’instant (normal tant qu’aucun paiement n’a eu lieu).',
    });
  }

  const site = process.env.NEXT_PUBLIC_SITE_URL ?? '';
  checks.push(
    prod && (!site || site.includes('localhost'))
      ? { label: 'Adresse du site', state: 'bad', detail: 'NEXT_PUBLIC_SITE_URL pointe vers localhost ou est vide en production.' }
      : { label: 'Adresse du site', state: 'ok', detail: site || 'Non définie (local).' },
  );

  // la maintenance fait expirer les commandes oubliées : s'il en reste de très vieilles, elle ne tourne pas
  const stale = await admin()
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'awaiting_payment')
    .lt('created_at', new Date(Date.now() - 36 * 3600_000).toISOString())
    // une commande à l’avance attend normalement son heure
    .or(`scheduled_for.is.null,scheduled_for.lt.${new Date().toISOString()}`);
  checks.push(
    (stale.count ?? 0) > 0
      ? { label: 'Maintenance quotidienne', state: 'warn', detail: 'Elle semble ne pas tourner : lancez-la ci-dessous et vérifiez le planificateur.' }
      : { label: 'Maintenance quotidienne', state: 'ok', detail: 'Rien en retard.' },
  );

  const settings = await getPlatformSettings();
  checks.push(
    settings.orderingPaused
      ? { label: 'Interrupteur général', state: 'bad', detail: 'ACTIVÉ : les commandes sont coupées sur toute la plateforme.' }
      : { label: 'Interrupteur général', state: 'ok', detail: 'Désactivé : les commandes passent.' },
  );
  return checks;
}

/* ------------------------------------------------------------------ alertes en direct */

export type Alert = {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  tenantName?: string;
  tenantSlug?: string;
  title: string;
  detail: string;
  href: string;
};

const SEVERITY_RANK = { critical: 0, warning: 1, info: 2 } as const;
/** Durée lisible : « 12 min », « 3 h », « 5 jours ». */
const duration = (ms: number) => {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h`;
  return `${Math.round(min / 1440)} jours`;
};

/**
 * Problèmes en cours, recalculés à chaque appel (toujours à jour) :
 * les pannes qui empêchent un snack de travailler, et ce qui demande une action de l'opérateur.
 * La gestion des commandes (retards, encaissements, annulations) reste l'affaire du snack.
 */
export async function loadAlerts(): Promise<Alert[]> {
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const [tenantsRes, failedRes, refundRes, ticketsRes, settings, leadsRes, loginsRes] = await Promise.all([
    admin().from('tenants').select('id, slug, name, status, is_demo, timezone, opening_hours, closures, ordering_enabled, pay_online_enabled, service_last_seen_at'),
    admin().from('order_events').select('tenant_id').eq('type', 'payment_failed').gte('created_at', iso(now - 3600_000)).limit(1000),
    admin().from('audit_log').select('tenant_id').eq('action', 'order.refund_failed').gte('created_at', iso(now - 24 * 3600_000)).limit(200),
    admin().from('support_tickets').select('id, tenant_id, subject, priority, category, operator_unread, updated_at').neq('status', 'resolved').limit(200),
    getPlatformSettings(),
    admin().from('demo_requests').select('id, snack_name, created_at').eq('status', 'new').lt('created_at', iso(now - 24 * 3600_000)).limit(50),
    admin().from('audit_log').select('actor_email').eq('action', 'auth.login_failed').gte('created_at', iso(now - 10 * 60_000)).limit(500),
  ]);

  const tenants = tenantsRes.data ?? [];
  const byId = new Map(tenants.map((t) => [t.id, t]));
  const group = <T extends { tenant_id: string | null }>(rows: T[] | null) => {
    const m = new Map<string, T[]>();
    for (const r of rows ?? []) if (r.tenant_id) m.set(r.tenant_id, [...(m.get(r.tenant_id) ?? []), r]);
    return m;
  };
  const alerts: Alert[] = [];
  const add = (a: Alert) => alerts.push(a);
  const who = (id: string) => {
    const t = byId.get(id);
    return t ? { tenantName: t.name, tenantSlug: t.slug } : {};
  };

  if (settings.orderingPaused) {
    add({ id: 'platform-paused', severity: 'critical', title: 'Interrupteur général activé', detail: 'Plus aucune commande ne peut être passée, sur aucun restaurant.', href: '/console/system' });
  }

  const { openStatus, activeClosure, parseClosures, SCREEN_SILENCE_MS } = await import('@/lib/service');
  const { parseHours } = await import('./tenant');
  const mode = paymentsMode();

  for (const t of tenants) {
    if (t.status !== 'live' || t.is_demo) continue;
    const open = openStatus(parseHours(t.opening_hours), t.timezone, new Date(now)).isOpen && !activeClosure(parseClosures(t.closures), t.timezone, new Date(now));
    const seen = t.service_last_seen_at ? new Date(t.service_last_seen_at).getTime() : 0;
    // ouvert, commandes actives, mais personne ne regarde l'écran : les commandes arriveraient dans le vide
    if (open && t.ordering_enabled && now - seen > SCREEN_SILENCE_MS) {
      add({
        id: `screen-${t.id}`,
        severity: 'critical',
        ...who(t.id),
        title: 'Aucun écran de service connecté',
        detail: seen ? `Dernier signe de vie il y a ${duration(now - seen)}, alors que le restaurant est ouvert.` : 'Aucun écran de service n’a jamais été ouvert pour ce restaurant, alors qu’il est ouvert.',
        href: `/console/restaurants/${t.slug}`,
      });
    }
  }

  for (const [tid, rows] of group(failedRes.data)) {
    const t = byId.get(tid);
    if (!t || rows.length < 3) continue;
    add({ id: `payfail-${tid}`, severity: 'warning', ...who(tid), title: 'Paiements en ligne refusés à répétition', detail: 'Depuis 1 h. Un problème de compte Stripe ou de configuration est possible.', href: '/console/payments' });
  }
  for (const tid of group(refundRes.data).keys()) {
    add({ id: `refund-${tid}`, severity: 'critical', ...who(tid), title: 'Remboursement échoué', detail: 'Dans les dernières 24 h : prévenez le restaurant, un client n’a peut-être pas été remboursé.', href: '/console/journal' });
  }
  if (mode === 'stripe') {
    const { data: pays } = await admin().from('tenant_payments').select('tenant_id, charges_enabled');
    const ready = new Map((pays ?? []).map((p) => [p.tenant_id, p.charges_enabled]));
    for (const t of tenants) {
      if (t.status === 'live' && t.pay_online_enabled && !ready.get(t.id) && onlineProvider(t.is_demo, false) !== 'demo') {
        add({ id: `stripe-${t.id}`, severity: 'critical', ...who(t.id), title: 'Paiement en ligne activé mais compte Stripe non prêt', detail: 'Les clients qui choisissent « payer en ligne » seront bloqués.', href: '/console/payments' });
      }
    }
  }
  for (const b of await loadBilling()) {
    if (b.isDemo || b.status === 'none' || b.status === 'cancelled' || !b.nextBillingAt) continue;
    const days = Math.round((new Date(b.nextBillingAt).getTime() - Date.parse(businessDate(new Date(now), TZ))) / 86_400_000);
    const due = b.monthlyCents + b.marketingCents;
    if (days < 0 && due > 0) add({ id: `due-${b.tenantId}`, severity: 'warning', tenantName: b.name, tenantSlug: b.slug, title: `Échéance en retard de ${-days} jour${-days > 1 ? 's' : ''}`, detail: `${(due / 100).toFixed(2)} € attendus depuis le ${b.nextBillingAt}.`, href: '/console/billing' });
    else if (days <= 3 && due > 0) add({ id: `duesoon-${b.tenantId}`, severity: 'info', tenantName: b.name, tenantSlug: b.slug, title: `Échéance ${days <= 0 ? 'aujourd’hui' : `dans ${days} jour${days > 1 ? 's' : ''}`}`, detail: `${(due / 100).toFixed(2)} € à encaisser. Pensez à envoyer un rappel.`, href: '/console/billing' });
    if (b.contractEnd) {
      const left = Math.round((new Date(b.contractEnd).getTime() - Date.parse(businessDate(new Date(now), TZ))) / 86_400_000);
      if (left >= 0 && left <= 30) add({ id: `contract-${b.tenantId}`, severity: 'info', tenantName: b.name, tenantSlug: b.slug, title: `Contrat à renouveler dans ${left} jour${left > 1 ? 's' : ''}`, detail: `Fin du contrat le ${b.contractEnd}.`, href: '/console/billing' });
    }
  }
  for (const l of leadsRes.data ?? []) {
    add({ id: `lead-${l.id}`, severity: 'warning', title: `Demande de démo sans réponse : ${l.snack_name}`, detail: `Reçue il y a plus de ${Math.max(24, Math.round((now - new Date(l.created_at).getTime()) / 3600_000))} h. Votre promesse est une réponse sous 24 h.`, href: '/console/demandes' });
  }
  const failedLogins = new Map<string, number>();
  for (const r of loginsRes.data ?? []) failedLogins.set(r.actor_email ?? '?', (failedLogins.get(r.actor_email ?? '?') ?? 0) + 1);
  for (const [email, n] of failedLogins) {
    if (n >= 5) add({ id: `brute-${email}`, severity: 'critical', title: 'Tentatives de connexion répétées', detail: `${n} échecs en 10 minutes pour « ${email} » : attaque possible. Suspendez le compte si besoin.`, href: '/console/journal' });
  }
  for (const k of ticketsRes.data ?? []) {
    const waitingMin = (now - new Date(k.updated_at).getTime()) / 60_000;
    if (k.operator_unread && k.priority !== 'urgent' && waitingMin > 120) {
      add({ id: `ticket-late-${k.id}`, severity: 'warning', ...who(k.tenant_id), title: `Sans réponse depuis ${Math.round(waitingMin / 60)} h : ${k.subject}`, detail: 'Un restaurant attend votre réponse.', href: `/console/support/${k.id}` });
    }
    if (k.priority === 'urgent' || k.operator_unread) {
      add({
        id: `ticket-${k.id}`,
        severity: k.priority === 'urgent' ? 'critical' : 'info',
        ...who(k.tenant_id),
        title: k.priority === 'urgent' ? `Message URGENT : ${k.subject}` : `Nouveau message : ${k.subject}`,
        detail: k.priority === 'urgent' ? 'Un restaurant signale un problème urgent.' : 'Un restaurant vous a écrit.',
        href: `/console/support/${k.id}`,
      });
    }
  }

  return alerts.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
}

/* ------------------------------------------------------------------ support */

export type TicketRow = {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  operatorUnread: boolean;
  tenantUnread: boolean;
  createdAt: string;
  updatedAt: string;
  createdByEmail: string | null;
};

const toTicket = (k: {
  id: string; tenant_id: string; subject: string; category: string; priority: string; status: string;
  operator_unread: boolean; tenant_unread: boolean; created_at: string; updated_at: string; created_by_email: string | null;
  tenants: unknown;
}): TicketRow => {
  const t = k.tenants as { name: string; slug: string } | null;
  return {
    id: k.id, tenantId: k.tenant_id, tenantName: t?.name ?? '—', tenantSlug: t?.slug ?? '', subject: k.subject, category: k.category,
    priority: k.priority, status: k.status, operatorUnread: k.operator_unread, tenantUnread: k.tenant_unread,
    createdAt: k.created_at, updatedAt: k.updated_at, createdByEmail: k.created_by_email,
  };
};

export async function loadTickets(opts: { tenantId?: string; status?: string } = {}): Promise<TicketRow[]> {
  let q = admin().from('support_tickets').select('*, tenants(name, slug)').order('updated_at', { ascending: false }).limit(200);
  if (opts.tenantId) q = q.eq('tenant_id', opts.tenantId);
  if (opts.status === 'open') q = q.neq('status', 'resolved');
  else if (opts.status) q = q.eq('status', opts.status);
  const { data } = await q;
  return (data ?? []).map(toTicket);
}

export type TicketMessage = { id: string; role: 'tenant' | 'operator'; author: string | null; body: string; at: string };

export async function loadTicket(id: string, tenantId?: string): Promise<{ ticket: TicketRow; messages: TicketMessage[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  let q = admin().from('support_tickets').select('*, tenants(name, slug)').eq('id', id);
  if (tenantId) q = q.eq('tenant_id', tenantId);
  const { data } = await q.maybeSingle();
  if (!data) return null;
  const { data: msgs } = await admin().from('support_messages').select('*').eq('ticket_id', id).order('created_at');
  return {
    ticket: toTicket(data),
    messages: (msgs ?? []).map((m) => ({ id: m.id, role: m.author_role as 'tenant' | 'operator', author: m.author_email, body: m.body, at: m.created_at })),
  };
}

export async function countUnreadTickets(): Promise<{ operator: number; urgent: number }> {
  const { data } = await admin().from('support_tickets').select('priority, operator_unread').neq('status', 'resolved');
  const rows = data ?? [];
  return { operator: rows.filter((r) => r.operator_unread).length, urgent: rows.filter((r) => r.priority === 'urgent').length };
}

export async function countTenantUnread(tenantId: string): Promise<number> {
  const { count } = await admin().from('support_tickets').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('tenant_unread', true);
  return count ?? 0;
}

/* ------------------------------------------------------------------ annonces */

export type Announcement = { id: string; tenantId: string | null; tenantName: string | null; level: 'info' | 'warning' | 'critical'; title: string; body: string | null; active: boolean; expiresAt: string | null; createdAt: string };

export async function loadAnnouncements(): Promise<Announcement[]> {
  const { data } = await admin().from('announcements').select('*, tenants(name)').order('created_at', { ascending: false }).limit(100);
  return (data ?? []).map((a) => ({
    id: a.id,
    tenantId: a.tenant_id,
    tenantName: (a.tenants as unknown as { name: string } | null)?.name ?? null,
    level: a.level as Announcement['level'],
    title: a.title,
    body: a.body,
    active: a.active,
    expiresAt: a.expires_at,
    createdAt: a.created_at,
  }));
}

/** Annonces visibles par un snack : celles pour tous + celles qui lui sont adressées, actives et non expirées. */
export async function activeAnnouncementsFor(tenantId: string): Promise<Pick<Announcement, 'id' | 'level' | 'title' | 'body'>[]> {
  const { data } = await admin()
    .from('announcements')
    .select('id, level, title, body, expires_at, tenant_id')
    .eq('active', true)
    .or(`tenant_id.is.null,tenant_id.eq.${tenantId}`)
    .order('created_at', { ascending: false })
    .limit(5);
  const now = Date.now();
  return (data ?? [])
    .filter((a) => !a.expires_at || new Date(a.expires_at).getTime() > now)
    .map((a) => ({ id: a.id, level: a.level as Announcement['level'], title: a.title, body: a.body }));
}

/* ------------------------------------------------------------------ « ce snack est-il prêt ? » */

export type CheckItem = { key: string; label: string; ok: boolean; blocking: boolean; detail: string };

/**
 * Liste de contrôle avant mise en ligne d'un snack (les points « bloquants » empêchent la publication sans forçage).
 * Les contrôles eux-mêmes vivent dans le registre `src/lib/golive` : on ne les déclare plus ici.
 */
export async function loadChecklist(tenantId: string): Promise<CheckItem[]> {
  const results = await runGoLiveChecks(admin(), tenantId);
  return results.map((r) => ({ key: r.key, label: r.label, ok: r.ok, blocking: r.level === 'blocking', detail: r.detail }));
}

/* ------------------------------------------------------------------ facturation */

export type BillingRow = {
  tenantId: string; slug: string; name: string; tenantStatus: string; isDemo: boolean;
  plan: string | null; status: 'trial' | 'active' | 'past_due' | 'cancelled' | 'none';
  setupCents: number; monthlyCents: number; marketingCents: number;
  startedAt: string | null; nextBillingAt: string | null; contractEnd: string | null; note: string;
};

export async function loadBilling(): Promise<BillingRow[]> {
  const [tenants, bills] = await Promise.all([
    admin().from('tenants').select('id, slug, name, status, is_demo').order('name'),
    admin().from('tenant_billing').select('*'),
  ]);
  const by = new Map((bills.data ?? []).map((b) => [b.tenant_id, b]));
  return (tenants.data ?? []).map((t) => {
    const b = by.get(t.id);
    return {
      tenantId: t.id, slug: t.slug, name: t.name, tenantStatus: t.status, isDemo: t.is_demo,
      plan: b?.plan ?? null, status: (b?.status as BillingRow['status']) ?? 'none',
      setupCents: b?.setup_cents ?? 0, monthlyCents: b?.monthly_cents ?? 0, marketingCents: b?.marketing_monthly_cents ?? 0,
      startedAt: b?.started_at ?? null, nextBillingAt: b?.next_billing_at ?? null, contractEnd: b?.contract_end ?? null, note: b?.note ?? '',
    };
  });
}

/* ------------------------------------------------------------------ divers */

export async function loadBlocked(): Promise<{ ipHash: string; reason: string | null; createdAt: string; by: string | null }[]> {
  const { data } = await admin().from('blocked_clients').select('*').order('created_at', { ascending: false }).limit(200);
  return (data ?? []).map((b) => ({ ipHash: b.ip_hash, reason: b.reason, createdAt: b.created_at, by: b.created_by }));
}

export async function loadLeadFunnel(): Promise<Record<'new' | 'contacted' | 'demo_done' | 'won' | 'lost', number>> {
  const { data } = await admin().from('demo_requests').select('status');
  const out = { new: 0, contacted: 0, demo_done: 0, won: 0, lost: 0 };
  for (const r of data ?? []) if (r.status in out) out[r.status as keyof typeof out]++;
  return out;
}

export type SearchHit = { kind: 'snack' | 'user' | 'lead' | 'ticket'; title: string; sub: string; href: string };

/** Recherche globale : snacks, comptes, demandes de démo, conversations. Jamais les commandes ni les clients des snacks. */
export async function globalSearch(raw: string): Promise<SearchHit[]> {
  const q = raw.trim().slice(0, 60);
  if (q.length < 2) return [];
  const like = `%${q.replace(/[%_,()]/g, '')}%`;
  const hits: SearchHit[] = [];
  const [tenants, leads, tickets, users] = await Promise.all([
    admin().from('tenants').select('slug, name, status').or(`name.ilike.${like},slug.ilike.${like}`).limit(8),
    admin().from('demo_requests').select('id, snack_name, name, city').or(`snack_name.ilike.${like},name.ilike.${like},city.ilike.${like},email.ilike.${like}`).limit(6),
    admin().from('support_tickets').select('id, subject, tenants(name)').ilike('subject', like).limit(6),
    admin().auth.admin.listUsers({ perPage: 500 }),
  ]);
  for (const t of tenants.data ?? []) hits.push({ kind: 'snack', title: t.name, sub: `/${t.slug} · ${t.status}`, href: `/console/restaurants/${t.slug}` });
  for (const u of (users.data.users ?? []).filter((u) => u.email?.toLowerCase().includes(q.toLowerCase())).slice(0, 6)) hits.push({ kind: 'user', title: u.email ?? '', sub: 'Compte', href: '/console/users' });
  for (const l of leads.data ?? []) hits.push({ kind: 'lead', title: l.snack_name, sub: `${l.name}${l.city ? ` · ${l.city}` : ''}`, href: '/console/demandes' });
  for (const k of tickets.data ?? []) hits.push({ kind: 'ticket', title: k.subject, sub: (k.tenants as unknown as { name: string } | null)?.name ?? '', href: `/console/support/${k.id}` });
  return hits;
}

/* ------------------------------------------------------------------ échéances et encaissements */

export type DueState = 'overdue' | 'due_soon' | 'ok' | 'none';
export type BillingLine = BillingRow & { dueCents: number; daysToDue: number | null; dueState: DueState; lastReminderAt: string | null };
export type BillingOverview = {
  lines: BillingLine[];
  mrrCents: number;
  overdueCents: number;
  upcoming30Cents: number;
  collectedMonthCents: number;
  payments: { id: string; tenantName: string; slug: string; kind: string; amountCents: number; dueDate: string; paidAt: string | null; method: string | null; note: string | null }[];
};

export async function loadBillingOverview(): Promise<BillingOverview> {
  const [rows, remind, pays] = await Promise.all([
    loadBilling(),
    admin().from('tenant_billing').select('tenant_id, last_reminder_at'),
    admin().from('billing_payments').select('*, tenants(name, slug)').order('due_date', { ascending: false }).limit(60),
  ]);
  const reminderBy = new Map((remind.data ?? []).map((r) => [r.tenant_id, r.last_reminder_at]));
  const today = Date.parse(businessDate(new Date(), TZ));
  const lines: BillingLine[] = rows
    .filter((r) => !r.isDemo)
    .map((r) => {
      const dueCents = r.monthlyCents + r.marketingCents;
      const daysToDue = r.nextBillingAt ? Math.round((new Date(r.nextBillingAt).getTime() - today) / 86_400_000) : null;
      const billable = r.status === 'active' || r.status === 'past_due' || r.status === 'trial';
      const dueState: DueState = !billable || daysToDue === null || dueCents === 0 ? 'none' : daysToDue < 0 ? 'overdue' : daysToDue <= 7 ? 'due_soon' : 'ok';
      return { ...r, dueCents, daysToDue, dueState, lastReminderAt: reminderBy.get(r.tenantId) ?? null };
    });
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const payments = (pays.data ?? []).map((p) => {
    const t = p.tenants as unknown as { name: string; slug: string } | null;
    return { id: p.id, tenantName: t?.name ?? '—', slug: t?.slug ?? '', kind: p.kind, amountCents: p.amount_cents, dueDate: p.due_date, paidAt: p.paid_at, method: p.method, note: p.note };
  });
  return {
    lines,
    mrrCents: lines.filter((l) => l.status === 'active' || l.status === 'past_due').reduce((n, l) => n + l.dueCents, 0),
    overdueCents: lines.filter((l) => l.dueState === 'overdue').reduce((n, l) => n + l.dueCents, 0),
    upcoming30Cents: lines.filter((l) => l.daysToDue !== null && l.daysToDue >= 0 && l.daysToDue <= 30).reduce((n, l) => n + l.dueCents, 0),
    collectedMonthCents: payments.filter((p) => p.paidAt && new Date(p.paidAt) >= monthStart).reduce((n, p) => n + p.amountCents, 0),
    payments,
  };
}

/* ------------------------------------------------------------------ support vu par un snack */

export type TenantTicket = { id: string; subject: string; category: string; priority: string; status: string; tenantUnread: boolean; updatedAt: string; messages: TicketMessage[] };

export async function loadTenantSupport(tenantId: string): Promise<TenantTicket[]> {
  const { data: tickets } = await admin().from('support_tickets').select('*').eq('tenant_id', tenantId).order('updated_at', { ascending: false }).limit(50);
  const ids = (tickets ?? []).map((t) => t.id);
  const { data: msgs } = ids.length ? await admin().from('support_messages').select('*').in('ticket_id', ids).order('created_at') : { data: [] };
  return (tickets ?? []).map((t) => ({
    id: t.id,
    subject: t.subject,
    category: t.category,
    priority: t.priority,
    status: t.status,
    tenantUnread: t.tenant_unread,
    updatedAt: t.updated_at,
    messages: (msgs ?? []).filter((m) => m.ticket_id === t.id).map((m) => ({ id: m.id, role: m.author_role as 'tenant' | 'operator', author: m.author_email, body: m.body, at: m.created_at })),
  }));
}

/* ------------------------------------------------------------------ fiche détaillée d'un snack */

export type TenantDetail = {
  members: { id: string; email: string; role: string; lastSignInAt: string | null; banned: boolean }[];
  counts: { products: number; categories: number; groups: number; options: number; photosPct: number };
  billing: BillingRow | null;
  payments: { account: string | null; chargesEnabled: boolean; feeBps: number; feeFixedCents: number };
};

export async function loadTenantDetail(tenantId: string): Promise<TenantDetail> {
  const [mem, prods, cats, groups, opts, pay, billing] = await Promise.all([
    admin().from('tenant_members').select('user_id, role').eq('tenant_id', tenantId),
    admin().from('products').select('image_url').eq('tenant_id', tenantId),
    admin().from('categories').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId),
    admin().from('option_groups').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId),
    admin().from('options').select('image_url').eq('tenant_id', tenantId),
    admin().from('tenant_payments').select('*').eq('tenant_id', tenantId).maybeSingle(),
    loadBilling(),
  ]);
  const wanted = new Set((mem.data ?? []).map((m) => m.user_id));
  const list = wanted.size > 0 ? await admin().auth.admin.listUsers({ perPage: 500 }) : null;
  const byId = new Map((list?.data.users ?? []).filter((u) => wanted.has(u.id)).map((u) => [u.id, u]));
  const products = prods.data ?? [];
  const options = opts.data ?? [];
  const total = products.length + options.length;
  const done = products.filter((p) => p.image_url).length + options.filter((o) => o.image_url).length;
  return {
    members: (mem.data ?? []).map((m) => {
      const u = byId.get(m.user_id);
      return { id: m.user_id, email: u?.email ?? '(compte introuvable)', role: m.role, lastSignInAt: u?.last_sign_in_at ?? null, banned: Boolean(u?.banned_until && new Date(u.banned_until).getTime() > Date.now()) };
    }),
    counts: { products: products.length, categories: cats.count ?? 0, groups: groups.count ?? 0, options: options.length, photosPct: total ? Math.round((done / total) * 100) : 0 },
    billing: billing.find((b) => b.tenantId === tenantId) ?? null,
    payments: { account: pay.data?.stripe_account_id ?? null, chargesEnabled: pay.data?.charges_enabled ?? false, feeBps: pay.data?.platform_fee_bps ?? 0, feeFixedCents: pay.data?.platform_fee_fixed_cents ?? 0 },
  };
}
