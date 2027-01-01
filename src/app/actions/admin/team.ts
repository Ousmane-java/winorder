'use server';

import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { passwordSchema } from '@/lib/password';
import { auditAccess } from '@/lib/audit';
import { notifyPasswordResetNotice, notifyTeamInvite } from '@/lib/email/events';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Access } from '@/lib/auth';
import { fail, guard, type ActionResult } from './shared';

/**
 * Qui peut agir sur quel compte :
 *  - l'opérateur de la plateforme configure tout (mise en place) ;
 *  - le gérant gère SON équipe : il ajoute, retire et dépanne les comptes « équipe », jamais un autre gérant, jamais lui-même.
 * Renvoie le rôle actuel de la cible sur ce snack, ou un message d'erreur.
 */
async function authorizeTarget(access: Access, userId: string): Promise<{ role: 'manager' | 'staff' } | { error: string }> {
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from('tenant_members').select('role').eq('tenant_id', access.tenant.id).eq('user_id', userId).maybeSingle();
  if (!data) return { error: 'Ce compte ne fait pas partie de votre équipe.' };
  if (access.role === 'manager') {
    if (userId === access.userId) return { error: 'Utilisez « Mon compte » pour modifier votre propre accès.' };
    if (data.role !== 'staff') return { error: 'Seule l’équipe Winorder peut modifier un compte gérant.' };
  }
  return { role: data.role as 'manager' | 'staff' };
}

const roleSchema = z.enum(['manager', 'staff']);
const idSchema = z.string().uuid();

const addSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(120),
  password: passwordSchema,
  role: roleSchema,
});

/**
 * Ajoute un compte au snack (il n'y a pas d'inscription publique).
 * Le gérant crée des comptes « équipe » ; seul l'opérateur peut créer un gérant ou rattacher un compte déjà existant.
 */
export async function addMember(slug: string, input: z.infer<typeof addSchema>): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Informations invalides.');
  const { email, password, role } = parsed.data;
  if (g.access.role === 'manager' && role !== 'staff') return fail('Seule l’équipe Winorder peut créer un compte gérant.');
  const admin = createSupabaseAdminClient();

  let userId: string | null = null;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { must_change_password: true } });
  if (created.data.user) {
    userId = created.data.user.id;
  } else {
    // un gérant ne peut pas rattacher un compte qui existe ailleurs : ce serait donner accès à quelqu'un sans son accord
    if (g.access.role === 'manager') return fail('Cette adresse e-mail est déjà utilisée. Contactez le support Winorder pour la rattacher.');
    // le compte existe déjà : on le rattache sans toucher à son mot de passe
    const list = await admin.auth.admin.listUsers({ perPage: 1000 });
    userId = list.data.users.find((u) => u.email?.toLowerCase() === email)?.id ?? null;
  }
  if (!userId) return fail('Impossible de créer ce compte.');

  const { error } = await admin
    .from('tenant_members')
    .upsert({ tenant_id: g.access.tenant.id, user_id: userId, role }, { onConflict: 'tenant_id,user_id' });
  if (error) return fail('Impossible d’ajouter ce membre.');
  await auditAccess(g.access, 'team.member_added', { email, role });
  // e-mail de bienvenue (sans mot de passe : le gérant le communique lui-même) ; n'échoue jamais l'action
  await notifyTeamInvite({ tenantId: g.access.tenant.id, to: email, role, invitedBy: g.access.role === 'operator' ? 'l’équipe Winorder' : null });
  return { ok: true };
}

/** Changer un rôle (promouvoir en gérant) : réservé à l'opérateur. */
export async function setMemberRole(slug: string, userId: string, role: 'manager' | 'staff'): Promise<ActionResult> {
  const g = await guard(slug, 'operator');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(userId).success || !roleSchema.safeParse(role).success) return fail('Requête invalide.');
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('tenant_members').update({ role }).eq('tenant_id', g.access.tenant.id).eq('user_id', userId);
  if (error) return fail('Enregistrement impossible.');
  await auditAccess(g.access, 'team.role_changed', { userId, role });
  return { ok: true };
}

export async function removeMember(slug: string, userId: string): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(userId).success) return fail('Requête invalide.');
  const target = await authorizeTarget(g.access, userId);
  if ('error' in target) return fail(target.error);
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('tenant_members').delete().eq('tenant_id', g.access.tenant.id).eq('user_id', userId);
  if (error) return fail('Suppression impossible.');
  await auditAccess(g.access, 'team.member_removed', { userId });
  return { ok: true };
}

/**
 * Mot de passe oublié par un membre de l'équipe : le gérant en génère un temporaire (affiché une seule fois),
 * le membre devra le changer dès sa première connexion. Refusé si le compte sert aussi sur un autre snack.
 */
export async function resetMemberPassword(slug: string, userId: string): Promise<ActionResult<{ password: string }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(userId).success) return fail('Requête invalide.');
  const target = await authorizeTarget(g.access, userId);
  if ('error' in target) return fail(target.error);
  const admin = createSupabaseAdminClient();
  const [{ count }, { data: platform }] = await Promise.all([
    admin.from('tenant_members').select('tenant_id', { count: 'exact', head: true }).eq('user_id', userId),
    admin.from('platform_admins').select('user_id').eq('user_id', userId).maybeSingle(),
  ]);
  if (platform || (count ?? 0) > 1) return fail('Ce compte est utilisé ailleurs : le support Winorder doit s’en charger.');
  const alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const password = Array.from({ length: 14 }, () => alphabet[randomInt(alphabet.length)]).join('') + '!7';
  const res = await admin.auth.admin.updateUserById(userId, { password, user_metadata: { must_change_password: true } });
  if (res.error) return fail('Action impossible.');
  await auditAccess(g.access, 'team.password_reset', { userId });
  // le membre est prévenu par e-mail (jamais le mot de passe lui-même)
  const { data: target_user } = await admin.auth.admin.getUserById(userId);
  if (target_user.user?.email) await notifyPasswordResetNotice({ tenantId: g.access.tenant.id, to: target_user.user.email });
  return { ok: true, password };
}
