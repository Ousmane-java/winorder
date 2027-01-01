import 'server-only';
import { createHash } from 'node:crypto';
import { asLocalized } from '@/lib/data/catalog';
import { parseHours } from '@/lib/data/tenant';
import { parseClosures } from '@/lib/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { LIMITS, siteUrl } from './config';
import { notifyManagers, notifyOperators } from './events';
import { processOutbox, tenantMail, type Deps, type ProcessSummary } from './outbox';
import { loadPreferences, tenantMembers } from './recipients';
import { isEnabled, type EmailKind } from './kinds';
import { addDaysYmd, closureRemindersDue, digestsDue, morningDue } from './schedule';
import type { EmailData } from './templates';

/* ------------------------------------------------------------------ incidents d'alerte */

export type IncidentKind = 'screen_offline' | 'payment_blocked' | 'refund_failed';
export type DetectedIncident = { tenantId: string; kind: IncidentKind };

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ALERT_ID = new RegExp(`^(screen|stripe|refund)-(${UUID})$`);
const KIND_OF: Record<string, IncidentKind> = { screen: 'screen_offline', stripe: 'payment_blocked', refund: 'refund_failed' };

/** Transforme les alertes du moteur existant (loadAlerts) en incidents à notifier aux gérants. */
export function detectIncidents(alerts: { id: string }[]): DetectedIncident[] {
  const out = new Map<string, DetectedIncident>();
  for (const a of alerts) {
    const m = ALERT_ID.exec(a.id);
    if (!m) continue;
    const kind = KIND_OF[m[1]!]!;
    out.set(`${m[2]}:${kind}`, { tenantId: m[2]!, kind });
  }
  return [...out.values()];
}

/**
 * Quand prévenir : un premier e-mail une fois l'incident confirmé (évite les fausses alertes d'une tablette qui redémarre),
 * puis des rappels espacés, en nombre limité. `reminders[k]` = minutes d'attente avant le rappel n° k+1.
 */
export const POLICY: Record<IncidentKind, { firstAfterMinutes: number; reminders: number[] }> = {
  // écran : immédiat s’il tombe en plein service (voir screenContext) ; 5 min de marge seulement à l’ouverture
  screen_offline: { firstAfterMinutes: 5, reminders: [10, 30, 60] },
  payment_blocked: { firstAfterMinutes: 5, reminders: [240, 720] },
  refund_failed: { firstAfterMinutes: 0, reminders: [] },
};

type IncidentRow = { id: string; tenant_id: string; kind: string; opened_at: string; last_notified_at: string | null; notified_count: number };

/** Faut-il (re)notifier cet incident à l'instant `now` ? Pure : testée sans base. */
export function notificationDue(kind: IncidentKind, incident: { openedAt: Date; lastNotifiedAt: Date | null; notifiedCount: number }, now: Date, urgent = false): boolean {
  const p = POLICY[kind];
  if (incident.notifiedCount === 0) return urgent || now.getTime() - incident.openedAt.getTime() >= p.firstAfterMinutes * 60_000;
  const wait = p.reminders[incident.notifiedCount - 1];
  if (wait === undefined || !incident.lastNotifiedAt) return false;
  return now.getTime() - incident.lastNotifiedAt.getTime() >= wait * 60_000;
}

/** L’écran tombe « en plein service » s’il donnait signe de vie il y a peu, ou si des commandes attendent. */
async function screenContext(tenantId: string, now: Date): Promise<{ seenMinutes: number | null; waiting: number; phone: string | null; urgent: boolean }> {
  const admin = createSupabaseAdminClient();
  const [{ data: t }, { count }] = await Promise.all([
    admin.from('tenants').select('service_last_seen_at, phone').eq('id', tenantId).maybeSingle(),
    admin
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .in('status', ['awaiting_payment', 'preparing'])
      // une commande en ligne pas encore payée n’est pas à préparer
      .or('payment_method.eq.counter,status.eq.preparing')
      // une commande « pour plus tard » ne compte que lorsque son heure approche
      .or(`scheduled_for.is.null,scheduled_for.lte.${new Date(now.getTime() + 20 * 60_000).toISOString()}`)
      // … y compris une commande passée la nuit d’avant pour maintenant
      .or(`created_at.gte.${new Date(now.getTime() - 3 * 3_600_000).toISOString()},scheduled_for.gte.${new Date(now.getTime() - 3 * 3_600_000).toISOString()}`),
  ]);
  const seenMinutes = t?.service_last_seen_at ? Math.max(1, Math.round((now.getTime() - new Date(t.service_last_seen_at).getTime()) / 60_000)) : null;
  const waiting = count ?? 0;
  return { seenMinutes, waiting, phone: t?.phone || null, urgent: waiting > 0 || (seenMinutes !== null && seenMinutes <= 30) };
}

export type IncidentAction = { tenantId: string; kind: IncidentKind; action: 'open' | 'notify' | 'resolve'; number?: number };

export async function syncIncidents(opts: { detected: DetectedIncident[]; now: Date; dryRun?: boolean; tenantIds?: string[]; deps?: Deps }): Promise<IncidentAction[]> {
  const { now, dryRun } = opts;
  const admin = createSupabaseAdminClient();
  const scope = opts.tenantIds ? new Set(opts.tenantIds) : null;
  const detected = opts.detected.filter((d) => !scope || scope.has(d.tenantId));
  const actions: IncidentAction[] = [];

  let q = admin.from('alert_incidents').select('id, tenant_id, kind, opened_at, last_notified_at, notified_count').is('resolved_at', null);
  if (opts.tenantIds) q = q.in('tenant_id', opts.tenantIds);
  const { data: open } = await q;
  const openByKey = new Map<string, IncidentRow>((open ?? []).map((r) => [`${r.tenant_id}:${r.kind}`, r]));
  const activeKeys = new Set(detected.map((d) => `${d.tenantId}:${d.kind}`));

  // incidents terminés : l'alerte a disparu
  for (const [key, row] of openByKey) {
    if (activeKeys.has(key)) continue;
    actions.push({ tenantId: row.tenant_id, kind: row.kind as IncidentKind, action: 'resolve' });
    if (!dryRun) await admin.from('alert_incidents').update({ resolved_at: now.toISOString() }).eq('id', row.id).is('resolved_at', null);
  }

  for (const d of detected) {
    const tm = await tenantMail(d.tenantId);
    if (!tm || tm.isDemo) continue;
    let row = openByKey.get(`${d.tenantId}:${d.kind}`);
    if (!row) {
      actions.push({ tenantId: d.tenantId, kind: d.kind, action: 'open' });
      if (dryRun) {
        // on simule l'ouverture pour savoir si un e-mail partirait tout de suite
        row = { id: 'dry', tenant_id: d.tenantId, kind: d.kind, opened_at: now.toISOString(), last_notified_at: null, notified_count: 0 };
      } else {
        const { data: created, error } = await admin.from('alert_incidents').insert({ tenant_id: d.tenantId, kind: d.kind, opened_at: now.toISOString(), last_seen_at: now.toISOString() }).select('id, tenant_id, kind, opened_at, last_notified_at, notified_count').single();
        if (error || !created) continue; // un autre planificateur vient de l'ouvrir : il s'en occupe
        row = created;
      }
    } else if (!dryRun) {
      await admin.from('alert_incidents').update({ last_seen_at: now.toISOString() }).eq('id', row.id);
    }

    const screen = d.kind === 'screen_offline' ? await screenContext(d.tenantId, now) : null;
    const due = notificationDue(d.kind, { openedAt: new Date(row.opened_at), lastNotifiedAt: row.last_notified_at ? new Date(row.last_notified_at) : null, notifiedCount: row.notified_count }, now, screen?.urgent);
    if (!due) continue;
    const number = row.notified_count + 1;
    actions.push({ tenantId: d.tenantId, kind: d.kind, action: 'notify', number });
    if (dryRun) continue;

    const base = `${siteUrl()}/admin/${tm.slug}`;
    const dedupe = (r: { userId: string }) => `incident:${row!.id}:n${number}:${r.userId}`;
    if (screen) {
      await notifyManagers({ tenantId: d.tenantId, kind: 'screen_offline', data: { minutes: screen.seenMinutes, waiting: screen.waiting, serviceUrl: `${siteUrl()}/service/${tm.slug}`, reminder: number - 1 }, dedupe }, opts.deps);
      // l’opérateur : au début de la panne, puis une fois si elle dure
      if (number <= 2) {
        await notifyOperators({ tenantId: d.tenantId, kind: 'screen_offline_platform', data: { minutes: screen.seenMinutes, phone: screen.phone, reminder: number - 1, consoleUrl: `${siteUrl()}/console/restaurants/${tm.slug}` }, dedupe: (r) => `incident:${row!.id}:n${number}:op:${r.userId}` }, opts.deps);
      }
    } else if (d.kind === 'payment_blocked') {
      await notifyManagers({ tenantId: d.tenantId, kind: 'payment_blocked', data: { reason: 'account_incomplete', settingsUrl: `${base}/settings` }, dedupe }, opts.deps);
    } else {
      const since = new Date(now.getTime() - 24 * 3_600_000).toISOString();
      const { count } = await admin.from('audit_log').select('id', { count: 'exact', head: true }).eq('tenant_id', d.tenantId).eq('action', 'order.refund_failed').gte('created_at', since);
      await notifyManagers({ tenantId: d.tenantId, kind: 'refund_failed', data: { count: Math.max(1, count ?? 1), ordersUrl: `${base}/orders` }, dedupe }, opts.deps);
    }
    await admin.from('alert_incidents').update({ notified_count: number, last_notified_at: now.toISOString() }).eq('id', row.id);
  }
  return actions;
}

/* ------------------------------------------------------------------ e-mails programmés (soir, matin, fermetures) */

export type ScheduledItem = { tenantId: string; kind: 'daily_digest' | 'morning_ruptures' | 'closure_reminder'; key: string };

/** Produits et choix de menu actuellement en rupture (noms uniques, triés). */
export async function listRuptures(tenantId: string, locale: 'fr' | 'en'): Promise<string[]> {
  const admin = createSupabaseAdminClient();
  const [products, options, categories] = await Promise.all([
    admin.from('products').select('name, category_id').eq('tenant_id', tenantId).eq('is_available', false),
    admin.from('options').select('name').eq('tenant_id', tenantId).eq('is_available', false),
    admin.from('categories').select('id, is_active').eq('tenant_id', tenantId),
  ]);
  const active = new Set((categories.data ?? []).filter((c) => c.is_active).map((c) => c.id));
  const names = new Map<string, string>();
  const add = (raw: unknown) => {
    const l = asLocalized(raw);
    const label = (locale === 'en' ? l.en || l.fr : l.fr).trim();
    if (label) names.set(label.toLowerCase(), label);
  };
  for (const p of products.data ?? []) if (active.has(p.category_id)) add(p.name);
  for (const o of options.data ?? []) add(o.name);
  return [...names.values()].sort((a, b) => a.localeCompare(b, locale));
}

async function buildDigest(tenantId: string, ymd: string, locale: 'fr' | 'en', reportUrl: string): Promise<EmailData['daily_digest']> {
  const admin = createSupabaseAdminClient();
  const prev = addDaysYmd(ymd, -1);
  const [daily, previous, breakdown, top, ruptures] = await Promise.all([
    admin.rpc('stats_daily', { p_tenant: tenantId, p_from: ymd, p_to: ymd }),
    admin.rpc('stats_daily', { p_tenant: tenantId, p_from: prev, p_to: prev }),
    admin.rpc('stats_breakdown', { p_tenant: tenantId, p_from: ymd, p_to: ymd }),
    admin.rpc('stats_top_products', { p_tenant: tenantId, p_from: ymd, p_to: ymd, p_limit: 3 }),
    listRuptures(tenantId, locale),
  ]);
  const orders = (daily.data ?? []).reduce((s, r) => s + Number(r.orders), 0);
  const revenue = (daily.data ?? []).reduce((s, r) => s + Number(r.revenue), 0);
  const prevRevenue = (previous.data ?? []).reduce((s, r) => s + Number(r.revenue), 0);
  let online = 0;
  let counter = 0;
  for (const r of breakdown.data ?? []) {
    if (r.payment_method === 'online') online += Number(r.revenue);
    else if (r.payment_method === 'counter') counter += Number(r.revenue);
  }
  return {
    date: ymd,
    orders,
    revenueCents: revenue,
    averageCents: orders > 0 ? Math.round(revenue / orders) : 0,
    onlineCents: online,
    counterCents: counter,
    previousRevenueCents: prevRevenue > 0 ? prevRevenue : null,
    top: (top.data ?? []).map((r) => {
      const l = asLocalized(r.name);
      return { name: locale === 'en' ? l.en || l.fr : l.fr, qty: Number(r.quantity) };
    }),
    ruptures,
    reportUrl,
  };
}

const shortHash = (parts: string[]) => createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 10);

export async function runScheduledMails(opts: { now: Date; dryRun?: boolean; tenantIds?: string[]; deps?: Deps }): Promise<ScheduledItem[]> {
  const { now, dryRun } = opts;
  const admin = createSupabaseAdminClient();
  let q = admin.from('tenants').select('id, slug, name, timezone, opening_hours, closures, default_locale').eq('status', 'live').eq('is_demo', false);
  if (opts.tenantIds) q = q.in('id', opts.tenantIds);
  const { data: tenants } = await q;
  const planned: ScheduledItem[] = [];

  for (const t of tenants ?? []) {
    const locale: 'fr' | 'en' = t.default_locale === 'en' ? 'en' : 'fr';
    const hours = parseHours(t.opening_hours);
    const closures = parseClosures(t.closures);
    const digests = digestsDue(hours, closures, t.timezone, now);
    const morning = morningDue(hours, closures, t.timezone, now);
    const reminders = closureRemindersDue(closures, t.timezone, now);
    if (digests.length === 0 && !morning && reminders.length === 0) continue;

    const [members, prefs] = await Promise.all([tenantMembers(t.id, 'manager'), loadPreferences(t.id)]);
    const wanting = (kind: EmailKind) => members.filter((m) => isEnabled(kind, prefs.get(m.userId)?.get(kind)));
    const base = `${siteUrl()}/admin/${t.slug}`;

    for (const ymd of digests) {
      const to = wanting('daily_digest');
      if (to.length === 0) continue;
      for (const m of to) planned.push({ tenantId: t.id, kind: 'daily_digest', key: `digest:${t.id}:${m.userId}:${ymd}` });
      if (dryRun) continue;
      const data = await buildDigest(t.id, ymd, locale, `${base}/reports`);
      await notifyManagers({ tenantId: t.id, kind: 'daily_digest', data, dedupe: (r) => `digest:${t.id}:${r.userId}:${ymd}` }, opts.deps);
    }

    if (morning) {
      const to = wanting('morning_ruptures');
      const items = to.length > 0 ? await listRuptures(t.id, locale) : [];
      if (items.length > 0) {
        // même liste = au plus un rappel tous les 3 jours ; liste modifiée = nouveau rappel le lendemain matin
        const bucket = Math.floor(Date.parse(morning) / 86_400_000 / 3);
        const hash = shortHash(items);
        for (const m of to) planned.push({ tenantId: t.id, kind: 'morning_ruptures', key: `morning:${t.id}:${m.userId}:${hash}:${bucket}` });
        if (!dryRun) {
          await notifyManagers({ tenantId: t.id, kind: 'morning_ruptures', data: { items: items.slice(0, 12), total: items.length, catalogUrl: `${base}/catalog` }, dedupe: (r) => `morning:${t.id}:${r.userId}:${hash}:${bucket}` }, opts.deps);
        }
      }
    }

    for (const r of reminders) {
      const to = wanting('closure_reminder');
      if (to.length === 0) continue;
      const key = (userId: string) => `closure:${t.id}:${userId}:${r.when}:${r.closure.from}:${r.closure.to}`;
      for (const m of to) planned.push({ tenantId: t.id, kind: 'closure_reminder', key: key(m.userId) });
      if (dryRun) continue;
      const reason = r.closure.reason ? (locale === 'en' ? r.closure.reason.en || r.closure.reason.fr : r.closure.reason.fr) : null;
      await notifyManagers({ tenantId: t.id, kind: 'closure_reminder', data: { when: r.when, from: r.closure.from, to: r.closure.to, reason, reopen: r.reopen, settingsUrl: `${base}/announcements` }, dedupe: (rec) => key(rec.userId) }, opts.deps);
    }
  }
  return planned;
}

/* ------------------------------------------------------------------ tâche complète et entretien */

export type JobReport = { incidents: IncidentAction[]; scheduled: ScheduledItem[]; outbox: ProcessSummary | null };

/** Ce que fait le planificateur chaque minute : incidents d'alerte, e-mails programmés, nouveaux essais d'envoi. */
export async function runEmailJobs(opts: { now?: Date; dryRun?: boolean; alerts?: { id: string }[]; tenantIds?: string[]; deps?: Deps } = {}): Promise<JobReport> {
  const now = opts.now ?? new Date();
  let alerts = opts.alerts;
  if (!alerts) {
    const { loadAlerts } = await import('@/lib/data/platform');
    alerts = await loadAlerts();
  }
  const incidents = await syncIncidents({ detected: detectIncidents(alerts), now, dryRun: opts.dryRun, tenantIds: opts.tenantIds, deps: opts.deps });
  const scheduled = await runScheduledMails({ now, dryRun: opts.dryRun, tenantIds: opts.tenantIds, deps: opts.deps });
  const outbox = opts.dryRun ? null : await processOutbox(20, opts.deps);
  return { incidents, scheduled, outbox };
}

/** Entretien quotidien : on ne garde pas le journal (qui contient des adresses e-mail) plus de 90 jours. */
export async function runEmailMaintenance(now = new Date()): Promise<{ purgedEmails: number; purgedIncidents: number }> {
  const admin = createSupabaseAdminClient();
  const cutoff = new Date(now.getTime() - LIMITS.retentionDays * 86_400_000).toISOString();
  const emails = await admin.from('email_outbox').delete().lt('created_at', cutoff).not('status', 'in', '(queued,sending)').select('id');
  const incidents = await admin.from('alert_incidents').delete().lt('opened_at', new Date(now.getTime() - 180 * 86_400_000).toISOString()).not('resolved_at', 'is', null).select('id');
  return { purgedEmails: emails.data?.length ?? 0, purgedIncidents: incidents.data?.length ?? 0 };
}
