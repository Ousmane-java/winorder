'use server';

import { z } from 'zod';
import { auditAccess } from '@/lib/audit';
import { maskEmail, parseEmail } from '@/lib/email/address';
import { siteUrl } from '@/lib/email/config';
import { OPTIONAL_KINDS } from '@/lib/email/kinds';
import { enqueueEmail } from '@/lib/email/outbox';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { fail, guard, type ActionResult } from './shared';

const prefsSchema = z.record(z.string(), z.boolean());

/**
 * Choix des e-mails de CE membre (gérant). Seuls les e-mails facultatifs sont réglables :
 * les e-mails de compte et de sécurité (invitation, mot de passe) sont toujours envoyés.
 */
export async function saveNotificationPreferences(slug: string, input: Record<string, boolean>): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (g.access.role === 'operator') return fail('Les e-mails sont réglés par chaque membre du restaurant, depuis son propre compte.');
  const parsed = prefsSchema.safeParse(input);
  if (!parsed.success) return fail('Requête invalide.');
  const allowed = new Set<string>(OPTIONAL_KINDS);
  const rows = Object.entries(parsed.data)
    .filter(([kind]) => allowed.has(kind))
    .map(([kind, enabled]) => ({ tenant_id: g.access.tenant.id, user_id: g.access.userId, kind, enabled, updated_at: new Date().toISOString() }));
  if (rows.length === 0) return fail('Aucun réglage valide.');
  const { error } = await createSupabaseAdminClient().from('notification_preferences').upsert(rows, { onConflict: 'tenant_id,user_id,kind' });
  if (error) return fail('Enregistrement impossible.');
  await auditAccess(g.access, 'settings.notifications_changed', { disabled: rows.filter((r) => !r.enabled).map((r) => r.kind) });
  return { ok: true };
}

/** Adresse de contact du snack : c'est là qu'arrivent les réponses aux e-mails envoyés « au nom du snack ». Vide = aucune. */
export async function saveContactEmail(slug: string, email: string): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const trimmed = (email ?? '').trim();
  const value = trimmed === '' ? null : parseEmail(trimmed);
  if (trimmed !== '' && !value) return fail('Cette adresse e-mail n’est pas valide.');
  const { error } = await createSupabaseAdminClient()
    .from('tenant_notification_settings')
    .upsert({ tenant_id: g.access.tenant.id, contact_email: value, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id' });
  if (error) return fail('Enregistrement impossible.');
  await auditAccess(g.access, 'settings.contact_email_changed', { to: value ? maskEmail(value) : null });
  return { ok: true };
}

/** Envoie un e-mail de test À SOI-MÊME (jamais à une adresse saisie) : limité à 5 par jour. */
export async function sendTestEmail(slug: string): Promise<ActionResult<{ message: string }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const to = parseEmail(g.access.email);
  if (!to) return fail('Votre compte n’a pas d’adresse e-mail valide.');
  const res = await enqueueEmail({ kind: 'test', to, tenantId: g.access.tenant.id, data: { settingsUrl: `${siteUrl()}/admin/${slug}/settings` } });
  if (!res.ok) return fail(res.reason === 'rate_limited' ? 'Vous avez déjà fait plusieurs essais aujourd’hui. Réessayez demain.' : 'Impossible d’envoyer l’e-mail de test.');
  if (res.status === 'logged') return { ok: true, message: 'Mode test : l’e-mail a été enregistré dans le journal mais pas envoyé (l’envoi réel n’est pas encore activé sur cette installation).' };
  if (res.status === 'sent') return { ok: true, message: `E-mail envoyé à ${maskEmail(to)}. Pensez à regarder vos courriers indésirables.` };
  if (res.status === 'failed') return fail('L’envoi a échoué : l’opérateur Winorder voit l’erreur dans son journal.');
  return { ok: true, message: 'E-mail mis en file : il part dans quelques instants.' };
}
