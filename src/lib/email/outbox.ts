import 'server-only';
import { randomUUID } from 'node:crypto';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Database, Json } from '@/lib/supabase/database.types';
import { buildFrom, maskEmail, parseEmail, sanitizeSubject } from './address';
import { emailMode, LIMITS, resendConfig, siteUrl } from './config';
import { KINDS, isKind, type EmailKind } from './kinds';
import { sanitizeError, sendViaResend } from './resend';
import { renderEmail, type EmailData, type RenderContext } from './templates';

type Row = Database['public']['Tables']['email_outbox']['Row'];

/** Injections possibles pour les tests : un faux « fetch » et une heure fixe. */
export type Deps = { fetchImpl?: typeof fetch; now?: Date };

export type EnqueueInput<K extends EmailKind> = {
  kind: K;
  to: string;
  tenantId?: string | null;
  locale?: 'fr' | 'en';
  data: EmailData[K];
  /** même clé = même e-mail : on ne l'envoie jamais deux fois (incident, jour, destinataire…) */
  dedupeKey?: string;
  /** envoyer tout de suite (défaut) ; sinon le planificateur s'en charge */
  deliverNow?: boolean;
};

export type EnqueueResult =
  | { ok: true; id: string; status: string }
  | { ok: false; reason: 'invalid_address' | 'invalid_kind' | 'duplicate' | 'rate_limited' | 'payload' | 'render_failed' | 'db_error' };

/* ------------------------------------------------------------------ données sensibles : jamais dans le journal */

const SENSITIVE_KEY = /pass|secret|token|apikey|api_key|authorization|cookie|jwt|credential/i;
const SECRET_VALUE = new RegExp('\\b(?:[sr]k_(?:live|test)_[A-Za-z0-9]{8,}|re_[A-Za-z0-9_]{12,}|whsec_[A-Za-z0-9+/=]{8,}|eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{5,})\\b', 'g');

export const redactSecrets = (s: string): string => s.replace(SECRET_VALUE, '[masqué]');

/** Copie des données du modèle sans clé suspecte (mot de passe, jeton…), sans valeur qui ressemble à une clé, bornée en taille. */
export function safePayload(data: unknown, depth = 0): Json {
  if (data === null || data === undefined) return null;
  if (typeof data === 'string') return redactSecrets(data).slice(0, 500);
  if (typeof data === 'number') return Number.isFinite(data) ? data : null;
  if (typeof data === 'boolean') return data;
  if (depth >= 5) return null;
  if (Array.isArray(data)) return data.slice(0, 50).map((x) => safePayload(x, depth + 1));
  if (typeof data === 'object') {
    const out: Record<string, Json> = {};
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      if (SENSITIVE_KEY.test(k)) continue;
      out[k.slice(0, 60)] = safePayload(v, depth + 1);
    }
    return out;
  }
  return null;
}

/* ------------------------------------------------------------------ contexte d'un snack */

export type TenantMail = { id: string; slug: string; name: string; locale: 'fr' | 'en'; isDemo: boolean; contactEmail: string | null };

export async function tenantMail(tenantId: string): Promise<TenantMail | null> {
  const admin = createSupabaseAdminClient();
  const [{ data: t }, { data: s }] = await Promise.all([
    admin.from('tenants').select('id, slug, name, default_locale, is_demo').eq('id', tenantId).maybeSingle(),
    admin.from('tenant_notification_settings').select('contact_email').eq('tenant_id', tenantId).maybeSingle(),
  ]);
  if (!t) return null;
  return { id: t.id, slug: t.slug, name: t.name, locale: t.default_locale === 'en' ? 'en' : 'fr', isDemo: t.is_demo, contactEmail: parseEmail(s?.contact_email ?? '') };
}

function renderContext(tm: TenantMail | null, locale: 'fr' | 'en'): RenderContext {
  return { locale, tenantName: tm?.name ?? null, settingsUrl: tm ? `${siteUrl()}/admin/${tm.slug}/settings` : null };
}

const iso = (ms: number) => new Date(ms).toISOString();

/** Plafonds par type pour les e-mails que n'importe quel membre peut déclencher à la main. */
const PER_RECIPIENT_PER_DAY: Partial<Record<EmailKind, number>> = { test: 5, manager_invite: 10, team_invite: 10, password_reset_notice: 10 };

/* ------------------------------------------------------------------ mise en file */

export async function enqueueEmail<K extends EmailKind>(input: EnqueueInput<K>, deps: Deps = {}): Promise<EnqueueResult> {
  const now = (deps.now ?? new Date()).getTime();
  const to = parseEmail(input.to);
  if (!to) return { ok: false, reason: 'invalid_address' };
  if (!isKind(input.kind)) return { ok: false, reason: 'invalid_kind' };

  const admin = createSupabaseAdminClient();
  const tm = input.tenantId ? await tenantMail(input.tenantId) : null;
  const locale = input.locale ?? tm?.locale ?? 'fr';

  let payload: Json;
  try {
    payload = safePayload(input.data);
    if (JSON.stringify(payload).length > 8000) return { ok: false, reason: 'payload' };
  } catch {
    return { ok: false, reason: 'payload' };
  }

  let rendered;
  try {
    // on fabrique l'e-mail dès maintenant avec les données FILTRÉES : ce qui est enregistré est exactement ce qui sera envoyé
    rendered = renderEmail(input.kind, payload as unknown as EmailData[K], renderContext(tm, locale));
  } catch {
    return { ok: false, reason: 'render_failed' };
  }

  const base: Database['public']['Tables']['email_outbox']['Insert'] = {
    tenant_id: tm?.id ?? null,
    kind: input.kind,
    recipient: to,
    locale,
    subject: redactSecrets(sanitizeSubject(rendered.subject)),
    preview: redactSecrets(rendered.text).slice(0, 600),
    payload: (payload ?? {}) as NonNullable<Json>,
    dedupe_key: input.dedupeKey ? input.dedupeKey.slice(0, 200) : null,
  };

  // adresse qui a rebondi ou signalé un abus : on n'y écrit plus
  const { data: suppressed } = await admin.from('email_suppressions').select('email').eq('email', to).maybeSingle();
  if (suppressed) return insertRow(admin, { ...base, status: 'suppressed', last_error: 'adresse rebondie ou signalée' }, false, deps);

  // limites : un snack ne peut pas en faire envoyer sans fin, et une boîte ne peut pas être inondée
  const counted = ['cancelled', 'suppressed'];
  const [perRecipient, perTenant] = await Promise.all([
    admin.from('email_outbox').select('id', { count: 'exact', head: true }).eq('recipient', to).gte('created_at', iso(now - 86_400_000)).not('status', 'in', `(${counted.join(',')})`),
    input.tenantId && !KINDS[input.kind].mandatory
      ? admin.from('email_outbox').select('id', { count: 'exact', head: true }).eq('tenant_id', input.tenantId).gte('created_at', iso(now - 3_600_000)).not('status', 'in', `(${counted.join(',')})`)
      : Promise.resolve({ count: 0 }),
  ]);
  const perKind = PER_RECIPIENT_PER_DAY[input.kind];
  let perKindCount = 0;
  if (perKind !== undefined) {
    const r = await admin.from('email_outbox').select('id', { count: 'exact', head: true }).eq('recipient', to).eq('kind', input.kind).gte('created_at', iso(now - 86_400_000)).not('status', 'in', `(${counted.join(',')})`);
    perKindCount = r.count ?? 0;
  }
  if ((perRecipient.count ?? 0) >= LIMITS.perRecipientPerDay || (perKind !== undefined && perKindCount >= perKind)) {
    return insertRow(admin, { ...base, status: 'cancelled', last_error: 'limite par destinataire atteinte' }, false, deps);
  }
  if ((perTenant.count ?? 0) >= LIMITS.perTenantPerHour) {
    return insertRow(admin, { ...base, status: 'cancelled', last_error: 'limite par restaurant atteinte' }, false, deps);
  }

  return insertRow(admin, { ...base, status: 'queued' }, input.deliverNow !== false, deps);
}

async function insertRow(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  row: Database['public']['Tables']['email_outbox']['Insert'],
  deliverNow: boolean,
  deps: Deps,
): Promise<EnqueueResult> {
  const { data, error } = await admin.from('email_outbox').insert({ ...row, next_attempt_at: (deps.now ?? new Date()).toISOString() }).select('id, status').single();
  if (error || !data) {
    if (error?.code === '23505') return { ok: false, reason: 'duplicate' };
    return { ok: false, reason: row.status === 'cancelled' || row.status === 'suppressed' ? 'rate_limited' : 'db_error' };
  }
  if (row.status === 'cancelled') return { ok: false, reason: 'rate_limited' };
  if (!deliverNow) return { ok: true, id: data.id, status: data.status };
  const status = await deliverById(data.id, deps);
  return { ok: true, id: data.id, status };
}

/* ------------------------------------------------------------------ envoi */

/** Prend une ligne « en attente » pour soi (aucun autre envoi ne peut la prendre) puis l'envoie. */
export async function deliverById(id: string, deps: Deps = {}): Promise<string> {
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin.from('email_outbox').select('*').eq('id', id).maybeSingle();
  if (!row) return 'missing';
  if (row.status !== 'queued') return row.status;
  const { data: claimed } = await admin
    .from('email_outbox')
    .update({ status: 'sending', attempts: row.attempts + 1, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'queued')
    .eq('attempts', row.attempts)
    .select('*')
    .maybeSingle();
  if (!claimed) return 'busy';
  return deliverRow(claimed, deps);
}

/** Envoie une ligne déjà réservée (statut « sending », tentative comptée) et enregistre le résultat. */
export async function deliverRow(row: Row, deps: Deps = {}): Promise<string> {
  const admin = createSupabaseAdminClient();
  const now = deps.now ?? new Date();
  const finish = async (patch: Database['public']['Tables']['email_outbox']['Update']) => {
    await admin.from('email_outbox').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', row.id);
    return (patch.status as string) ?? row.status;
  };

  if (!isKind(row.kind)) return finish({ status: 'failed', last_error: 'type inconnu' });
  const tm = row.tenant_id ? await tenantMail(row.tenant_id) : null;
  let rendered;
  try {
    rendered = renderEmail(row.kind, row.payload as unknown as EmailData[EmailKind], renderContext(tm, row.locale === 'en' ? 'en' : 'fr'));
  } catch {
    return finish({ status: 'failed', last_error: 'modèle illisible' });
  }

  const { data: suppressed } = await admin.from('email_suppressions').select('email').eq('email', row.recipient).maybeSingle();
  if (suppressed) return finish({ status: 'suppressed', last_error: 'adresse rebondie ou signalée' });

  if (emailMode() === 'log') {
    // développement : rien ne part, l'e-mail est seulement gardé dans le journal
    return finish({ status: 'logged', sent_at: now.toISOString(), last_error: null, preview: redactSecrets(rendered.text).slice(0, 600) });
  }

  const cfg = resendConfig();
  if (!cfg) return finish({ status: 'failed', last_error: 'EMAIL_MODE=resend mais RESEND_API_KEY ou EMAIL_FROM manque ou est invalide' });
  const from = buildFrom(cfg.from, tm?.name ?? null);
  if (!from) return finish({ status: 'failed', last_error: 'adresse d’envoi invalide' });

  const result = await sendViaResend(
    { apiKey: cfg.apiKey, from, to: row.recipient, subject: sanitizeSubject(rendered.subject), html: rendered.html, text: rendered.text, replyTo: tm?.contactEmail ?? null, idempotencyKey: row.id },
    deps.fetchImpl,
  );
  if (result.ok) return finish({ status: 'sent', provider_id: result.id, sent_at: now.toISOString(), last_error: null });

  const error = redactSecrets(sanitizeError(result.message, [cfg.apiKey])).slice(0, 380);
  if (result.retry && row.attempts < LIMITS.maxAttempts) {
    const wait = LIMITS.backoffMinutes[Math.min(row.attempts - 1, LIMITS.backoffMinutes.length - 1)] ?? 720;
    return finish({ status: 'queued', next_attempt_at: new Date(now.getTime() + wait * 60_000).toISOString(), last_error: error });
  }
  return finish({ status: 'failed', last_error: error });
}

export type ProcessSummary = { claimed: number; sent: number; logged: number; retry: number; failed: number; other: number };

/** Envoie ce qui est dû : nouveaux e-mails en attente et nouveaux essais après un échec temporaire. Sûr à lancer en parallèle. */
export async function processOutbox(limit = 20, deps: Deps = {}): Promise<ProcessSummary> {
  const admin = createSupabaseAdminClient();
  const { data } = await admin.rpc('claim_email_outbox', { p_limit: limit });
  const summary: ProcessSummary = { claimed: 0, sent: 0, logged: 0, retry: 0, failed: 0, other: 0 };
  for (const row of (data ?? []) as Row[]) {
    summary.claimed++;
    const status = await deliverRow(row, deps);
    if (status === 'sent') summary.sent++;
    else if (status === 'logged') summary.logged++;
    else if (status === 'queued') summary.retry++;
    else if (status === 'failed') summary.failed++;
    else summary.other++;
  }
  return summary;
}

/**
 * E-mail qui contient un secret (lien à usage unique) : envoyé TOUT DE SUITE, et le journal n'en garde qu'une version sans le
 * secret. Il n'est jamais remis en file ni relancé : on fabrique un nouveau lien à la place.
 * `stored` = les mêmes données, secret remplacé par un texte neutre.
 */
export async function sendSecretEmail<K extends EmailKind>(
  input: { kind: K; to: string; tenantId: string; data: EmailData[K]; stored: EmailData[K] },
  deps: Deps = {},
): Promise<'sent' | 'logged' | 'failed' | 'suppressed' | 'rate_limited'> {
  const now = deps.now ?? new Date();
  const to = parseEmail(input.to);
  if (!to) return 'failed';
  const admin = createSupabaseAdminClient();
  const tm = await tenantMail(input.tenantId);
  const context = renderContext(tm, tm?.locale ?? 'fr');
  const kept = renderEmail(input.kind, input.stored, context);

  const log = async (status: 'sent' | 'logged' | 'failed' | 'suppressed' | 'cancelled', extra: { last_error?: string; provider_id?: string } = {}) => {
    const { error } = await admin.from('email_outbox').insert({
      tenant_id: tm?.id ?? null,
      kind: input.kind,
      recipient: to,
      locale: context.locale,
      subject: sanitizeSubject(kept.subject),
      preview: kept.text.slice(0, 600),
      payload: {},
      status,
      attempts: 1,
      sent_at: status === 'sent' || status === 'logged' ? now.toISOString() : null,
      ...extra,
    });
    if (error) console.error('email journal', input.kind, error.message);
  };

  const { data: suppressed } = await admin.from('email_suppressions').select('email').eq('email', to).maybeSingle();
  if (suppressed) {
    await log('suppressed', { last_error: 'adresse rebondie ou signalée' });
    return 'suppressed';
  }
  const { count } = await admin.from('email_outbox').select('id', { count: 'exact', head: true }).eq('recipient', to).eq('kind', input.kind).gte('created_at', iso(now.getTime() - 86_400_000)).neq('status', 'cancelled');
  if ((count ?? 0) >= (PER_RECIPIENT_PER_DAY[input.kind] ?? LIMITS.perRecipientPerDay)) {
    await log('cancelled', { last_error: 'limite par destinataire atteinte' });
    return 'rate_limited';
  }
  if (emailMode() === 'log') {
    await log('logged');
    return 'logged';
  }
  const cfg = resendConfig();
  const from = cfg ? buildFrom(cfg.from, null) : null;
  if (!cfg || !from) {
    await log('failed', { last_error: 'EMAIL_MODE=resend mais RESEND_API_KEY ou EMAIL_FROM manque ou est invalide' });
    return 'failed';
  }
  const rendered = renderEmail(input.kind, input.data, context);
  const result = await sendViaResend(
    { apiKey: cfg.apiKey, from, to, subject: sanitizeSubject(rendered.subject), html: rendered.html, text: rendered.text, replyTo: null, idempotencyKey: randomUUID() },
    deps.fetchImpl,
  );
  if (result.ok) {
    await log('sent', { provider_id: result.id });
    return 'sent';
  }
  await log('failed', { last_error: redactSecrets(sanitizeError(result.message, [cfg.apiKey])).slice(0, 380) });
  return 'failed';
}

/** Les e-mails à lien secret ne se relancent pas : le journal ne contient pas le lien. */
const NEVER_REQUEUE = '(manager_invite)';

/** Remet un e-mail échoué dans la file (action de l'opérateur). */
export async function requeueEmail(id: string): Promise<boolean> {
  const { data } = await createSupabaseAdminClient()
    .from('email_outbox')
    .update({ status: 'queued', attempts: 0, next_attempt_at: new Date().toISOString(), last_error: null, updated_at: new Date().toISOString() })
    .eq('id', id)
    .in('status', ['failed', 'bounced', 'cancelled'])
    .not('kind', 'in', NEVER_REQUEUE)
    .select('id')
    .maybeSingle();
  return Boolean(data);
}

export const displayRecipient = (email: string) => maskEmail(email);
