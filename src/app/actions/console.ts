'use server';

import { updateTag } from 'next/cache';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { assertOperator } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { expireStaleOrders } from '@/lib/data/board';
import { loadChecklist } from '@/lib/data/platform';
import { expireStaleOnlineOrders, refundOnlineOrder } from '@/lib/payments/orders';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const admin = () => createSupabaseAdminClient();

async function operator() {
  try {
    return await assertOperator();
  } catch {
    return null;
  }
}

/** Interrupteur général : coupe (ou rétablit) la prise de commande sur TOUTE la plateforme. */
export async function setPlatformPause(paused: boolean, message: string): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const parsed = z.object({ paused: z.boolean(), message: z.string().trim().max(200) }).safeParse({ paused, message });
  if (!parsed.success) return fail('Message trop long (200 caractères maximum).');
  const { error } = await admin()
    .from('platform_settings')
    .update({ ordering_paused: parsed.data.paused, pause_message: parsed.data.message || null, updated_at: new Date().toISOString(), updated_by: op.email ?? null })
    .eq('id', true);
  if (error) return fail('Enregistrement impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, action: 'platform.pause', details: { paused: parsed.data.paused, message: parsed.data.message || null } });
  return { ok: true };
}

const statusSchema = z.enum(['draft', 'pending_review', 'live', 'suspended']);

/** Statut d'un snack : brouillon, en validation, en ligne, suspendu. Publier avec des points bloquants demande une confirmation explicite. */
export async function setTenantStatusConsole(slug: string, status: string, force = false): Promise<Result<{ blockers?: string[] }>> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const parsed = statusSchema.safeParse(status);
  if (!parsed.success || !/^[a-z0-9-]{2,60}$/.test(slug)) return fail('Requête invalide.');
  const { data: tenant } = await admin().from('tenants').select('id, status').eq('slug', slug).maybeSingle();
  if (!tenant) return fail('Snack introuvable.');

  if (parsed.data === 'live' && !force) {
    const blockers = (await loadChecklist(tenant.id)).filter((c) => c.blocking && !c.ok).map((c) => `${c.label} : ${c.detail}`);
    if (blockers.length > 0) return { ok: false, error: 'Ce snack n’est pas prêt : ' + blockers.join(' · ') };
  }
  const { error } = await admin().from('tenants').update({ status: parsed.data }).eq('id', tenant.id);
  if (error) return fail('Enregistrement impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: tenant.id, tenantSlug: slug, action: 'tenant.status', details: { from: tenant.status, to: parsed.data, forced: force } });
  updateTag(`tenant:${slug}`);
  updateTag('tenants');
  return { ok: true };
}

/** Pause / reprise des commandes d'UN snack depuis la console (même effet que le bouton de son écran de service). */
export async function setTenantOrdering(slug: string, enabled: boolean, reason?: { fr: string; en?: string }): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const { data: tenant } = await admin().from('tenants').select('id').eq('slug', slug).maybeSingle();
  if (!tenant) return fail('Snack introuvable.');
  const parsedReason = reason ? z.object({ fr: z.string().trim().min(1).max(200), en: z.string().trim().max(200).optional() }).safeParse(reason) : null;
  if (reason && !parsedReason?.success) return fail('Le message est limité à 200 caractères.');
  const message = !enabled && parsedReason?.success ? { fr: parsedReason.data.fr, ...(parsedReason.data.en ? { en: parsedReason.data.en } : {}) } : null;
  const { error } = await admin().from('tenants').update({ ordering_enabled: enabled, pause_message: message }).eq('id', tenant.id);
  if (error) return fail('Enregistrement impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: tenant.id, tenantSlug: slug, action: 'tenant.ordering', details: { enabled, reason: message?.fr ?? null } });
  updateTag(`tenant:${slug}`);
  return { ok: true };
}

/** Suspend ou rétablit un compte (le compte ne peut plus se connecter). Jamais soi-même, jamais un autre opérateur. */
export async function setUserBanned(userId: string, banned: boolean): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!z.string().uuid().safeParse(userId).success) return fail('Requête invalide.');
  if (userId === op.id) return fail('Tu ne peux pas suspendre ton propre compte.');
  const { data: isOp } = await admin().from('platform_admins').select('user_id').eq('user_id', userId).maybeSingle();
  if (isOp) return fail('Un compte opérateur ne peut pas être suspendu depuis ici.');
  const res = await admin().auth.admin.updateUserById(userId, { ban_duration: banned ? '876000h' : 'none' });
  if (res.error) return fail('Action impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, action: banned ? 'user.suspended' : 'user.restored', details: { user: res.data.user.email ?? userId } });
  return { ok: true };
}

/* ------------------------------------------------------------------ annonces */

const announcementSchema = z.object({
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().max(600),
  level: z.enum(['info', 'warning', 'critical']),
  /** slug d'un snack, ou '' pour tous */
  tenant: z.string().trim().max(60),
  hours: z.number().int().min(0).max(24 * 60),
});

export async function createAnnouncement(input: z.infer<typeof announcementSchema>): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const parsed = announcementSchema.safeParse(input);
  if (!parsed.success) return fail('Titre obligatoire (100 caractères max), message de 600 caractères max.');
  const v = parsed.data;
  let tenantId: string | null = null;
  if (v.tenant) {
    const { data } = await admin().from('tenants').select('id').eq('slug', v.tenant).maybeSingle();
    if (!data) return fail('Snack introuvable.');
    tenantId = data.id;
  }
  const { error } = await admin().from('announcements').insert({
    tenant_id: tenantId,
    level: v.level,
    title: v.title,
    body: v.body || null,
    expires_at: v.hours > 0 ? new Date(Date.now() + v.hours * 3600_000).toISOString() : null,
    created_by: op.email ?? null,
  });
  if (error) return fail('Enregistrement impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, tenantSlug: v.tenant || null, action: 'announcement.created', details: { title: v.title, level: v.level, target: v.tenant || 'tous' } });
  return { ok: true };
}

export async function setAnnouncementActive(id: string, active: boolean): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!z.string().uuid().safeParse(id).success) return fail('Requête invalide.');
  const { error } = await admin().from('announcements').update({ active }).eq('id', id);
  if (error) return fail('Enregistrement impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, action: 'announcement.toggled', details: { id, active } });
  return { ok: true };
}

export async function deleteAnnouncement(id: string): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!z.string().uuid().safeParse(id).success) return fail('Requête invalide.');
  const { error } = await admin().from('announcements').delete().eq('id', id);
  if (error) return fail('Suppression impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, action: 'announcement.deleted', details: { id } });
  return { ok: true };
}

/* ------------------------------------------------------------------ support (côté opérateur) */

const replySchema = z.object({ id: z.string().uuid(), body: z.string().trim().min(1).max(4000), status: z.enum(['open', 'in_progress', 'resolved']) });

/** Répond à un snack ; le message apparaît dans son espace Support, avec un badge « non lu ». */
export async function replyToTicket(input: z.infer<typeof replySchema>): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return fail('Écris un message (4000 caractères maximum).');
  const v = parsed.data;
  const { data: ticket } = await admin().from('support_tickets').select('id, tenant_id').eq('id', v.id).maybeSingle();
  if (!ticket) return fail('Conversation introuvable.');
  const { error } = await admin().from('support_messages').insert({ ticket_id: v.id, author_role: 'operator', author_email: op.email ?? null, body: v.body });
  if (error) return fail('Envoi impossible.');
  await admin().from('support_tickets').update({ status: v.status, operator_unread: false, tenant_unread: true, updated_at: new Date().toISOString() }).eq('id', v.id);
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: ticket.tenant_id, action: 'support.replied', details: { ticket: v.id, status: v.status } });
  return { ok: true };
}

export async function setTicketStatus(id: string, status: 'open' | 'in_progress' | 'resolved'): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!z.string().uuid().safeParse(id).success || !z.enum(['open', 'in_progress', 'resolved']).safeParse(status).success) return fail('Requête invalide.');
  const { error } = await admin().from('support_tickets').update({ status, operator_unread: false, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) return fail('Enregistrement impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, action: 'support.status', details: { ticket: id, status } });
  return { ok: true };
}

export async function markTicketReadByOperator(id: string): Promise<void> {
  if (!(await operator()) || !z.string().uuid().safeParse(id).success) return;
  await admin().from('support_tickets').update({ operator_unread: false }).eq('id', id);
}

/* ------------------------------------------------------------------ facturation par snack */

const billingSchema = z.object({
  plan: z.string().trim().max(40),
  status: z.enum(['trial', 'active', 'past_due', 'cancelled']),
  setupEuros: z.number().min(0).max(100_000),
  monthlyEuros: z.number().min(0).max(100_000),
  marketingEuros: z.number().min(0).max(100_000),
  startedAt: z.string().trim(),
  nextBillingAt: z.string().trim(),
  contractEnd: z.string().trim(),
  note: z.string().trim().max(2000),
});
const dateOrNull = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** Ce que le snack paie à Winorder (mise en place, abonnement, marketing) : sert au suivi du chiffre d'affaires récurrent. */
export async function saveBilling(slug: string, input: z.infer<typeof billingSchema>): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const parsed = billingSchema.safeParse(input);
  if (!parsed.success) return fail('Vérifie les montants et les dates.');
  const v = parsed.data;
  const { data: tenant } = await admin().from('tenants').select('id').eq('slug', slug).maybeSingle();
  if (!tenant) return fail('Snack introuvable.');
  const { error } = await admin().from('tenant_billing').upsert(
    {
      tenant_id: tenant.id,
      plan: v.plan || null,
      status: v.status,
      setup_cents: Math.round(v.setupEuros * 100),
      monthly_cents: Math.round(v.monthlyEuros * 100),
      marketing_monthly_cents: Math.round(v.marketingEuros * 100),
      started_at: dateOrNull(v.startedAt),
      next_billing_at: dateOrNull(v.nextBillingAt),
      contract_end: dateOrNull(v.contractEnd),
      note: v.note || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'tenant_id' },
  );
  if (error) return fail('Enregistrement impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: tenant.id, tenantSlug: slug, action: 'billing.saved', details: { status: v.status, monthly: v.monthlyEuros, marketing: v.marketingEuros } });
  return { ok: true };
}

/* ------------------------------------------------------------------ interventions sur un snack */

/** Fait expirer tout de suite les commandes oubliées d'un snack (à encaisser ou à payer en ligne trop anciennes). */
export async function forceExpireOrders(slug: string): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const { data: t } = await admin().from('tenants').select('id, counter_expiry_minutes').eq('slug', slug).maybeSingle();
  if (!t) return fail('Snack introuvable.');
  await expireStaleOrders(t.id, t.counter_expiry_minutes);
  await expireStaleOnlineOrders(t.id);
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: t.id, tenantSlug: slug, action: 'tenant.expire_orders' });
  return { ok: true };
}

/** Vide les commandes d'un snack de DÉMONSTRATION (les visiteurs du site marketing y passent des commandes de test). */
export async function purgeDemoOrders(slug: string): Promise<Result<{ deleted: number }>> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const { data: t } = await admin().from('tenants').select('id, is_demo').eq('slug', slug).maybeSingle();
  if (!t) return fail('Snack introuvable.');
  if (!t.is_demo) return fail('Seul un snack de démonstration peut être vidé ainsi.');
  const { data, error } = await admin().from('orders').delete().eq('tenant_id', t.id).select('id');
  if (error) return fail('Suppression impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: t.id, tenantSlug: slug, action: 'tenant.demo_purged', details: { deleted: data?.length ?? 0 } });
  return { ok: true, deleted: data?.length ?? 0 };
}

/** Suppression définitive d'un snack et de TOUTES ses données. Il doit être hors ligne, et son adresse recopiée à la main. */
export async function deleteTenantConsole(slug: string, confirmSlug: string): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (confirmSlug.trim() !== slug) return fail('L’adresse recopiée ne correspond pas.');
  const { data: t } = await admin().from('tenants').select('id, status, name, is_demo').eq('slug', slug).maybeSingle();
  if (!t) return fail('Snack introuvable.');
  if (t.status === 'live') return fail('Mets d’abord ce snack hors ligne (brouillon ou suspendu) avant de le supprimer.');
  const { count } = await admin().from('orders').select('id', { count: 'exact', head: true }).eq('tenant_id', t.id).eq('payment_status', 'paid').gte('created_at', new Date(Date.now() - 90 * 86_400_000).toISOString());
  if ((count ?? 0) > 0 && !t.is_demo) return fail(`Ce snack a ${count} commande(s) payée(s) sur les 90 derniers jours : exporte ses données puis suspends-le plutôt que de le supprimer.`);
  // le journal est écrit AVANT : il garde la trace même si le snack disparaît
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: t.id, tenantSlug: slug, action: 'tenant.deleted', details: { name: t.name } });
  const { error } = await admin().from('tenants').delete().eq('id', t.id);
  if (error) return fail('Suppression impossible.');
  updateTag(`tenant:${slug}`);
  updateTag('tenants');
  return { ok: true };
}

/* ------------------------------------------------------------------ appareils bloqués */

export async function blockClientFromOrder(orderId: string, reason: string): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!z.string().uuid().safeParse(orderId).success) return fail('Requête invalide.');
  const { data: order } = await admin().from('orders').select('ip_hash, tenant_id').eq('id', orderId).maybeSingle();
  if (!order?.ip_hash) return fail('Aucune empreinte d’appareil pour cette commande (déjà anonymisée ?).');
  const { error } = await admin().from('blocked_clients').upsert({ ip_hash: order.ip_hash, reason: reason.trim().slice(0, 200) || null, created_by: op.email ?? null }, { onConflict: 'ip_hash' });
  if (error) return fail('Enregistrement impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: order.tenant_id, action: 'client.blocked', details: { order: orderId, reason: reason.trim().slice(0, 200) || null } });
  return { ok: true };
}

export async function unblockClient(ipHash: string): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const { error } = await admin().from('blocked_clients').delete().eq('ip_hash', ipHash.slice(0, 64));
  if (error) return fail('Suppression impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, action: 'client.unblocked' });
  return { ok: true };
}

/* ------------------------------------------------------------------ RGPD */

/** Anonymise les données personnelles des commandes de plus de N jours (le chiffre d'affaires est conservé). */
export async function anonymizeOldOrders(days: number): Promise<Result<{ count: number }>> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const parsed = z.number().int().min(30).max(3650).safeParse(days);
  if (!parsed.success) return fail('Choisis une durée entre 30 jours et 10 ans.');
  const { data, error } = await admin().rpc('anonymize_old_orders', { p_days: parsed.data });
  if (error) return fail('Opération impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, action: 'gdpr.anonymize', details: { days: parsed.data, orders: Number(data ?? 0) } });
  return { ok: true, count: Number(data ?? 0) };
}

/* ------------------------------------------------------------------ comptes */

/** Génère un nouveau mot de passe temporaire (affiché UNE fois à l'opérateur, jamais enregistré ni journalisé). */
export async function resetUserPassword(userId: string): Promise<Result<{ password: string }>> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!z.string().uuid().safeParse(userId).success) return fail('Requête invalide.');
  if (userId === op.id) return fail('Change ton propre mot de passe depuis ton compte.');
  const alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const password = Array.from({ length: 16 }, () => alphabet[randomInt(alphabet.length)]).join('') + '!7';
  const res = await admin().auth.admin.updateUserById(userId, { password, user_metadata: { must_change_password: true } });
  if (res.error) return fail('Action impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, action: 'user.password_reset', details: { user: res.data.user.email ?? userId } });
  return { ok: true, password };
}

/** Promeut un compte au rang d'opérateur (accès à TOUTE la plateforme) ou le retire. Jamais soi-même, jamais le dernier opérateur. */
export async function setOperator(userId: string, on: boolean): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!z.string().uuid().safeParse(userId).success) return fail('Requête invalide.');
  if (!on) {
    if (userId === op.id) return fail('Tu ne peux pas te retirer toi-même le rang d’opérateur.');
    const { count } = await admin().from('platform_admins').select('user_id', { count: 'exact', head: true });
    if ((count ?? 0) <= 1) return fail('Il doit toujours rester au moins un opérateur.');
    const { error } = await admin().from('platform_admins').delete().eq('user_id', userId);
    if (error) return fail('Action impossible.');
  } else {
    const { error } = await admin().from('platform_admins').upsert({ user_id: userId }, { onConflict: 'user_id' });
    if (error) return fail('Action impossible.');
  }
  await audit({ actorId: op.id, actorEmail: op.email, action: on ? 'operator.granted' : 'operator.revoked', details: { user: userId } });
  return { ok: true };
}

/* ------------------------------------------------------------------ encaissements et rappels d'échéance */

const addMonth = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
};

const paymentSchema = z.object({
  kind: z.enum(['setup', 'subscription', 'marketing', 'other']),
  amountEuros: z.number().min(0).max(100_000),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  method: z.enum(['transfer', 'card', 'cash', 'other']),
  note: z.string().trim().max(300),
  /** décale la prochaine échéance d'un mois (cas normal d'un abonnement) */
  advance: z.boolean(),
});

/** Enregistre un paiement reçu d'un snack ; l'échéance suivante avance d'un mois et le compte repasse « à jour ». */
export async function recordBillingPayment(slug: string, input: z.infer<typeof paymentSchema>): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return fail('Vérifie le montant et la date.');
  const v = parsed.data;
  const { data: t } = await admin().from('tenants').select('id').eq('slug', slug).maybeSingle();
  if (!t) return fail('Snack introuvable.');
  const { error } = await admin().from('billing_payments').insert({
    tenant_id: t.id, kind: v.kind, amount_cents: Math.round(v.amountEuros * 100), due_date: v.dueDate, paid_at: new Date().toISOString(), method: v.method, note: v.note || null, recorded_by: op.email ?? null,
  });
  if (error) return fail('Enregistrement impossible.');
  if (v.advance) {
    await admin().from('tenant_billing').update({ next_billing_at: addMonth(v.dueDate), status: 'active', updated_at: new Date().toISOString() }).eq('tenant_id', t.id);
  }
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: t.id, tenantSlug: slug, action: 'billing.payment', details: { kind: v.kind, euros: v.amountEuros, method: v.method } });
  return { ok: true };
}

/** Rappel d'échéance : un message s'affiche en haut de l'espace du snack (gérant et équipe) jusqu'à ce que tu le retires. */
export async function sendPaymentReminder(slug: string): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const { data: t } = await admin().from('tenants').select('id, name').eq('slug', slug).maybeSingle();
  if (!t) return fail('Snack introuvable.');
  const { data: b } = await admin().from('tenant_billing').select('monthly_cents, marketing_monthly_cents, next_billing_at').eq('tenant_id', t.id).maybeSingle();
  if (!b?.next_billing_at) return fail('Aucune échéance renseignée pour ce snack.');
  const amount = ((b.monthly_cents + b.marketing_monthly_cents) / 100).toFixed(2).replace('.', ',');
  const date = new Date(b.next_billing_at).toLocaleDateString('fr-FR');
  const overdue = new Date(b.next_billing_at).getTime() < Date.now() - 86_400_000;
  const { error } = await admin().from('announcements').insert({
    tenant_id: t.id,
    level: overdue ? 'critical' : 'warning',
    title: overdue ? 'Votre échéance Winorder est en retard' : 'Rappel : échéance Winorder à venir',
    body: overdue ? `Votre règlement de ${amount} € était attendu le ${date}. Merci de le régulariser ou de nous contacter via la page Support.` : `Votre prochaine échéance de ${amount} € est prévue le ${date}.`,
    expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
    created_by: op.email ?? null,
  });
  if (error) return fail('Envoi impossible.');
  await admin().from('tenant_billing').update({ last_reminder_at: new Date().toISOString() }).eq('tenant_id', t.id);
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: t.id, tenantSlug: slug, action: 'billing.reminder', details: { overdue } });
  return { ok: true };
}

export async function markBillingStatus(slug: string, status: 'trial' | 'active' | 'past_due' | 'cancelled'): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!z.enum(['trial', 'active', 'past_due', 'cancelled']).safeParse(status).success) return fail('Statut invalide.');
  const { data: t } = await admin().from('tenants').select('id').eq('slug', slug).maybeSingle();
  if (!t) return fail('Snack introuvable.');
  const { error } = await admin().from('tenant_billing').upsert({ tenant_id: t.id, status, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id' });
  if (error) return fail('Enregistrement impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: t.id, tenantSlug: slug, action: 'billing.status', details: { status } });
  return { ok: true };
}

/** Lance tout de suite la maintenance quotidienne (normalement automatique, une fois par jour). */
export async function runMaintenanceNow(): Promise<Result<{ summary: string }>> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const { runDailyMaintenance } = await import('@/lib/ops/daily');
  const r = await runDailyMaintenance({ by: op.email ?? 'opérateur' });
  return { ok: true, summary: r.summary };
}

/**
 * Annulation d'une commande par l'opérateur (fraude, erreur grave). Une raison est obligatoire et journalisée.
 * Une commande payée en ligne est remboursée AVANT d'être annulée ; si le remboursement échoue, rien ne change.
 */
export async function cancelOrderConsole(orderId: string, reason: string): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const why = reason.trim();
  if (!z.string().uuid().safeParse(orderId).success || why.length < 3 || why.length > 200) return fail('Indique la raison de l’annulation (3 à 200 caractères).');
  const { data: order } = await admin().from('orders').select('id, tenant_id, status, payment_status, payment_method').eq('id', orderId).maybeSingle();
  if (!order || !['awaiting_payment', 'preparing', 'ready'].includes(order.status)) return fail('Cette commande a déjà changé.');
  const paid = order.payment_status === 'paid';
  if (paid && order.payment_method === 'online') {
    if (!(await refundOnlineOrder(orderId))) {
      await audit({ actorId: op.id, actorEmail: op.email, tenantId: order.tenant_id, action: 'order.refund_failed', details: { order: orderId } });
      return fail('Le remboursement a échoué : la commande n’a pas été annulée.');
    }
  }
  const { data } = await admin()
    .from('orders')
    .update({ status: 'cancelled', cancelled_at: new Date().toISOString(), ...(paid ? { payment_status: 'refunded' } : {}) })
    .eq('id', orderId)
    .eq('status', order.status)
    .select('id');
  if (!data?.length) return fail('Cette commande a déjà changé.');
  await admin().from('order_events').insert({ order_id: orderId, tenant_id: order.tenant_id, type: 'cancelled', user_id: op.id });
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: order.tenant_id, action: 'order.cancelled_by_operator', details: { order: orderId, reason: why, paid, online: order.payment_method === 'online' } });
  return { ok: true };
}
