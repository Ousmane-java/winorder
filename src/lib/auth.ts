import 'server-only';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase/server';
import type { TenantRow } from '@/lib/data/tenant';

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

export async function requireUser() {
  // Toute page privée est calculée à chaque requête (heure, session) : on le déclare avant de lire quoi que ce soit.
  await connection();
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  // mot de passe temporaire donné par l'opérateur : on doit le remplacer avant de continuer
  if (user.user_metadata?.must_change_password === true) redirect('/account?force=1');
  return user;
}

export type Access = { userId: string; email: string; tenant: TenantRow; role: Role };

/** Rôle de l'utilisateur sur un snack, ou null s'il n'y a aucun droit. */
export async function getAccess(slug: string): Promise<Access | null> {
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

/** Exige un rôle minimum : redirige vers la connexion, ou 404 si le snack est inaccessible. */
export async function requireAccess(slug: string, min: Role = 'staff'): Promise<Access> {
  const user = await requireUser();
  const access = await getAccess(slug);
  if (!access) notFound();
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
  if (access.role === 'operator') redirect(`/console/snacks/${slug}`);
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
  return user;
}

/** Variante pour les Server Actions : lève une erreur si le compte n'est pas opérateur. */
export async function assertOperator() {
  const user = await getCurrentUser();
  if (!user || !(await isPlatformAdmin(user.id))) throw new Error('forbidden');
  return user;
}
