import 'server-only';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createSupabaseAdminClient, createSupabaseServerClient, currentSpace } from '@/lib/supabase/server';
import { homeOf, withSpace } from '@/lib/supabase/space';
import type { TenantRow } from '@/lib/data/tenant';
import { isMfaRequired, mfaGate, mfaMode, parseTenantPolicy, type MfaGate } from '@/lib/security/mfa-policy';

/**
 * Couche d'accès (DAL) : TOUT contrôle de droits passe par ici, côté serveur,
 * au plus près des données. L'interface masque des boutons, mais ne protège rien.
 */

export type Role = 'operator' | 'manager' | 'staff';
const RANK: Record<Role, number> = { staff: 1, manager: 2, operator: 3 };

/** Utilisateur connecté (vérifié auprès de Supabase, pas simplement lu dans un cookie). */
export const getCurrentUser = cache(async () => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
});

export type MfaFactor = { id: string; name: string; createdAt: string };
export type Assurance = {
  /** niveau d'authentification de la session : aal1 = mot de passe seul, aal2 = mot de passe + code de l'application */
  level: 'aal1' | 'aal2' | null;
  hasVerifiedFactor: boolean;
  factors: MfaFactor[];
};

/** Niveau (aal1 / aal2) inscrit dans le jeton de session. Le jeton vient d'être vérifié par `getUser()` : on n'en lit que ce champ. */
function levelFromToken(token: string | undefined): 'aal1' | 'aal2' | null {
  if (!token) return null;
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { aal?: string };
    return payload.aal === 'aal2' ? 'aal2' : 'aal1';
  } catch {
    return null;
  }
}

/** Double authentification de la session courante : facteurs validés (liste fraîche de Supabase) et niveau atteint. */
export const getAssurance = cache(async (): Promise<Assurance> => {
  const user = await getCurrentUser();
  if (!user) return { level: null, hasVerifiedFactor: false, factors: [] };
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getSession();
  const factors = (user.factors ?? [])
    .filter((f) => f.factor_type === 'totp' && f.status === 'verified')
    .map((f) => ({ id: f.id, name: f.friendly_name ?? 'Application', createdAt: f.created_at }));
  return { level: levelFromToken(data.session?.access_token), hasVerifiedFactor: factors.length > 0, factors };
});

/** Que doit faire cette session pour ce rôle sur ce snack ? (voir src/lib/security/mfa-policy.ts) */
export async function mfaGateFor(role: Role, tenantPolicy?: string | null): Promise<MfaGate> {
  const a = await getAssurance();
  return mfaGate({ required: isMfaRequired(role, parseTenantPolicy(tenantPolicy), mfaMode()), hasVerifiedFactor: a.hasVerifiedFactor, level: a.level });
}

/** Redirige vers une page du compte sans changer de connexion, avec retour à l’accueil de l’espace. */
async function redirectInSpace(path: '/auth/mfa' | '/account?mfa=required' | '/account?force=1'): Promise<never> {
  const space = await currentSpace();
  const url = space === 'auto' ? path : `${path}${path.includes('?') ? '&' : '?'}next=${encodeURIComponent(homeOf(space))}`;
  redirect(withSpace(url, space));
}

async function redirectForGate(gate: MfaGate): Promise<void> {
  if (gate === 'verify') await redirectInSpace('/auth/mfa');
  if (gate === 'enroll') await redirectInSpace('/account?mfa=required');
}

/** La double authentification est-elle obligatoire pour ce compte, quelque part (opérateur, ou snack qui l'exige) ? */
export async function isMfaRequiredForUser(userId: string): Promise<boolean> {
  const mode = mfaMode();
  if (mode !== 'enforce') return false;
  if (await isPlatformAdmin(userId)) return true;
  const { data } = await createSupabaseAdminClient().from('tenant_members').select('role, tenants!inner(mfa_policy)').eq('user_id', userId);
  return (data ?? []).some((m) => isMfaRequired(m.role as Role, parseTenantPolicy((m.tenants as unknown as { mfa_policy: string }).mfa_policy), mode));
}

export async function requireUser() {
  // Toute page privée est calculée à chaque requête (heure, session) : on le déclare avant de lire quoi que ce soit.
  await connection();
  const user = await getCurrentUser();
  if (!user) {
    const space = await currentSpace();
    redirect(space === 'auto' ? '/login' : `/login?next=${encodeURIComponent(homeOf(space))}`);
  }
  // mot de passe temporaire donné par l'opérateur : on doit le remplacer avant de continuer
  if (user.user_metadata?.must_change_password === true) await redirectInSpace('/account?force=1');
  // quiconque a activé la double authentification doit la valider pour entrer, quelle que soit la politique
  const assurance = await getAssurance();
  if (assurance.hasVerifiedFactor && assurance.level !== 'aal2') await redirectInSpace('/auth/mfa');
  return user;
}

export type Access = { userId: string; email: string; tenant: TenantRow; role: Role };

/** Rôle de l'utilisateur sur un snack, ou null s'il n'y a aucun droit. NE contrôle PAS la double authentification. */
async function loadAccess(slug: string): Promise<Access | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const admin = createSupabaseAdminClient();
  const { data: tenant } = await admin.from('tenants').select('*').eq('slug', slug).maybeSingle();
  if (!tenant) return null;

  const { data: platform } = await admin.from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (platform) return { userId: user.id, email: user.email ?? '', tenant, role: 'operator' };

  const { data: member } = await admin
    .from('tenant_members')
    .select('role')
    .eq('tenant_id', tenant.id)
    .eq('user_id', user.id)
    .maybeSingle();
  if (!member) return null;
  return { userId: user.id, email: user.email ?? '', tenant, role: member.role as Role };
}

/**
 * Droits sur un snack, double authentification comprise : null si le compte n'a aucun droit OU si la double authentification
 * exigée n'est pas satisfaite (session sans code, ou compte pas encore activé alors que c'est obligatoire).
 * C'est le point d'entrée des routes (exports…) et des Server Actions : elles ne peuvent pas contourner la double authentification.
 */
export async function getAccess(slug: string): Promise<Access | null> {
  const access = await loadAccess(slug);
  if (!access) return null;
  return (await mfaGateFor(access.role, access.tenant.mfa_policy)) === 'ok' ? access : null;
}

/** Exige un rôle minimum : redirige vers la connexion, ou 404 si le snack est inaccessible. */
export async function requireAccess(slug: string, min: Role = 'staff'): Promise<Access> {
  const user = await requireUser();
  const access = await loadAccess(slug);
  if (!access) notFound();
  await redirectForGate(await mfaGateFor(access.role, access.tenant.mfa_policy));
  if (RANK[access.role] < RANK[min]) {
    redirect(access.role === 'staff' ? `/service/${slug}` : `/admin/${slug}`);
  }
  void user;
  return access;
}

/**
 * Pages OPÉRATIONNELLES d'un snack (écran de service, commandes, chiffres, support) : réservées à ses propres membres.
 * L'opérateur de la plateforme n'y entre jamais, ni par un lien ni à la main : il passe par la console
 * (vues agrégées, actions journalisées). C'est la garantie de transparence donnée aux snacks.
 */
export async function requireOperational(slug: string, min: Role = 'staff'): Promise<Access> {
  const access = await requireAccess(slug, min);
  if (access.role === 'operator') redirect(`/console/restaurants/${slug}`);
  return access;
}

/** Même règle pour les Server Actions : l'opérateur ne peut pas agir à la place d'un snack. */
export async function assertOperational(slug: string, min: Role = 'staff'): Promise<Access> {
  const access = await assertAccess(slug, min);
  if (access.role === 'operator') throw new Error('forbidden');
  return access;
}

export function atLeast(role: Role, min: Role): boolean {
  return RANK[role] >= RANK[min];
}

/** Variante pour les Server Actions : renvoie l'accès ou lève une erreur (jamais de redirection). */
export async function assertAccess(slug: string, min: Role = 'staff'): Promise<Access> {
  const access = await getAccess(slug);
  if (!access || RANK[access.role] < RANK[min]) throw new Error('forbidden');
  return access;
}

export type MySnack = { slug: string; name: string; role: Role; status: string };

/** Snacks accessibles à l'utilisateur courant (l'opérateur les voit tous). */
export async function listMySnacks(): Promise<MySnack[]> {
  const user = await requireUser();
  const admin = createSupabaseAdminClient();
  const { data: platform } = await admin.from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (platform) {
    const { data } = await admin.from('tenants').select('slug, name, status').order('name');
    return (data ?? []).map((t) => ({ ...t, role: 'operator' as Role }));
  }
  const { data } = await admin
    .from('tenant_members')
    .select('role, tenants!inner(slug, name, status)')
    .eq('user_id', user.id);
  return (data ?? []).map((m) => {
    const t = m.tenants as unknown as { slug: string; name: string; status: string };
    return { slug: t.slug, name: t.name, status: t.status, role: m.role as Role };
  });
}

async function isPlatformAdmin(userId: string): Promise<boolean> {
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from('platform_admins').select('user_id').eq('user_id', userId).maybeSingle();
  return !!data;
}

/** Page réservée à l'opérateur (toi) : 404 pour tout autre compte. */
export async function requireOperator() {
  const user = await requireUser();
  if (!(await isPlatformAdmin(user.id))) notFound();
  await redirectForGate(await mfaGateFor('operator'));
  return user;
}

/** Variante pour les Server Actions : lève une erreur si le compte n'est pas opérateur. */
export async function assertOperator() {
  const user = await getCurrentUser();
  if (!user || !(await isPlatformAdmin(user.id))) throw new Error('forbidden');
  if ((await mfaGateFor('operator')) !== 'ok') throw new Error('forbidden');
  return user;
}

/** Pour les routes (exports, etc.) : l'opérateur connecté, double authentification comprise, ou null. */
export async function getOperatorForRoute() {
  const user = await getCurrentUser();
  if (!user || !(await isPlatformAdmin(user.id))) return null;
  return (await mfaGateFor('operator')) === 'ok' ? user : null;
}
