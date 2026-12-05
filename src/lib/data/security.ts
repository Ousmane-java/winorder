import 'server-only';
import { mfaMode, parseTenantPolicy, type MfaMode, type TenantMfaPolicy } from '@/lib/security/mfa-policy';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export type SecurityMember = { userId: string; email: string; role: string; hasMfa: boolean };
export type SecurityTenant = { slug: string; name: string; policy: TenantMfaPolicy; members: SecurityMember[] };
export type SecurityOverview = { mode: MfaMode; operators: { userId: string; email: string; hasMfa: boolean }[]; tenants: SecurityTenant[] };

/** Qui a activé la double authentification, snack par snack (pour la console de l'opérateur). */
export async function loadSecurityOverview(): Promise<SecurityOverview> {
  const admin = createSupabaseAdminClient();
  const [users, ops, tenants, members] = await Promise.all([
    admin.auth.admin.listUsers({ perPage: 1000 }),
    admin.from('platform_admins').select('user_id'),
    admin.from('tenants').select('id, slug, name, mfa_policy').order('name'),
    admin.from('tenant_members').select('tenant_id, user_id, role'),
  ]);
  const byId = new Map(
    (users.data?.users ?? []).map((u) => [u.id, { email: u.email ?? '(sans e-mail)', hasMfa: (u.factors ?? []).some((f) => f.factor_type === 'totp' && f.status === 'verified') }]),
  );
  return {
    mode: mfaMode(),
    operators: (ops.data ?? []).map((o) => ({ userId: o.user_id, email: byId.get(o.user_id)?.email ?? '(inconnu)', hasMfa: byId.get(o.user_id)?.hasMfa ?? false })),
    tenants: (tenants.data ?? []).map((t) => ({
      slug: t.slug,
      name: t.name,
      policy: parseTenantPolicy(t.mfa_policy),
      members: (members.data ?? [])
        .filter((m) => m.tenant_id === t.id)
        .map((m) => ({ userId: m.user_id, email: byId.get(m.user_id)?.email ?? '(inconnu)', role: m.role, hasMfa: byId.get(m.user_id)?.hasMfa ?? false })),
    })),
  };
}
