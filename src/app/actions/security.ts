'use server';

import { z } from 'zod';
import { audit } from '@/lib/audit';
import { assertOperator } from '@/lib/auth';
import { parseTenantPolicy } from '@/lib/security/mfa-policy';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export type SecurityResult = { ok: true } | { ok: false; error: string };

/** L'opérateur décide, snack par snack, si la double authentification est obligatoire (gérants, ou tous les comptes). */
export async function setTenantMfaPolicy(slug: string, policy: string): Promise<SecurityResult> {
  let operator;
  try {
    operator = await assertOperator();
  } catch {
    return { ok: false, error: 'Action non autorisée.' };
  }
  const parsed = z.enum(['off', 'managers', 'all']).safeParse(policy);
  if (!parsed.success || !z.string().min(2).max(60).safeParse(slug).success) return { ok: false, error: 'Réglage invalide.' };
  const admin = createSupabaseAdminClient();
  const { data: tenant } = await admin.from('tenants').select('id, slug, mfa_policy').eq('slug', slug).maybeSingle();
  if (!tenant) return { ok: false, error: 'Restaurant introuvable.' };
  const { error } = await admin.from('tenants').update({ mfa_policy: parsed.data }).eq('id', tenant.id);
  if (error) return { ok: false, error: 'Enregistrement impossible.' };
  await audit({
    actorId: operator.id,
    actorEmail: operator.email,
    tenantId: tenant.id,
    tenantSlug: tenant.slug,
    action: 'tenant.mfa_policy_changed',
    details: { from: parseTenantPolicy(tenant.mfa_policy), to: parsed.data },
  });
  return { ok: true };
}

/**
 * Secours : un gérant a perdu son téléphone. L'opérateur, APRÈS avoir vérifié son identité (appel, message connu…), retire ses appareils :
 * il pourra se connecter avec son mot de passe et réactiver la double authentification. Journalisé. Jamais pour soi-même.
 */
export async function resetUserMfa(userId: string): Promise<SecurityResult> {
  let operator;
  try {
    operator = await assertOperator();
  } catch {
    return { ok: false, error: 'Action non autorisée.' };
  }
  if (!z.string().uuid().safeParse(userId).success) return { ok: false, error: 'Compte invalide.' };
  if (userId === operator.id) return { ok: false, error: 'Pour votre propre compte, utilisez « Mon compte » (ou la procédure de secours de docs/SECURITE.md).' };
  const admin = createSupabaseAdminClient();
  const { data: target } = await admin.auth.admin.getUserById(userId);
  if (!target.user) return { ok: false, error: 'Compte introuvable.' };
  const { data: list, error } = await admin.auth.admin.mfa.listFactors({ userId });
  if (error) return { ok: false, error: 'Impossible de lire les appareils de ce compte.' };
  let removed = 0;
  for (const f of list?.factors ?? []) {
    const res = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId });
    if (!res.error) removed++;
  }
  await audit({ actorId: operator.id, actorEmail: operator.email, action: 'auth.mfa_reset_by_operator', details: { target: target.user.email ?? userId, removed } });
  return { ok: true };
}
