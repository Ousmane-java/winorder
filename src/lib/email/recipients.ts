import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { parseEmail } from './address';
import { isEnabled, isKind, type EmailKind } from './kinds';

export type Recipient = { userId: string; email: string; role: 'manager' | 'staff' };

/** Membres d'un snack, avec leur adresse e-mail (lue chez Supabase Auth, jamais saisie à la main). */
export async function tenantMembers(tenantId: string, role?: 'manager' | 'staff'): Promise<Recipient[]> {
  const admin = createSupabaseAdminClient();
  let query = admin.from('tenant_members').select('user_id, role').eq('tenant_id', tenantId);
  if (role) query = query.eq('role', role);
  const { data } = await query;
  const out: Recipient[] = [];
  for (const m of data ?? []) {
    const { data: u } = await admin.auth.admin.getUserById(m.user_id);
    const email = parseEmail(u.user?.email ?? '');
    if (email) out.push({ userId: m.user_id, email, role: m.role as 'manager' | 'staff' });
  }
  return out;
}

/** Choix enregistrés d'un snack : pour chaque membre, les e-mails qu'il a activés ou désactivés. */
export async function loadPreferences(tenantId: string): Promise<Map<string, Map<EmailKind, boolean>>> {
  const { data } = await createSupabaseAdminClient().from('notification_preferences').select('user_id, kind, enabled').eq('tenant_id', tenantId);
  const out = new Map<string, Map<EmailKind, boolean>>();
  for (const r of data ?? []) {
    if (!isKind(r.kind)) continue;
    if (!out.has(r.user_id)) out.set(r.user_id, new Map());
    out.get(r.user_id)!.set(r.kind, r.enabled);
  }
  return out;
}

/** Les gérants d'un snack qui souhaitent recevoir ce type d'e-mail (leur choix, ou la valeur par défaut). */
export async function managersWanting(tenantId: string, kind: EmailKind): Promise<Recipient[]> {
  const [managers, prefs] = await Promise.all([tenantMembers(tenantId, 'manager'), loadPreferences(tenantId)]);
  return managers.filter((m) => isEnabled(kind, prefs.get(m.userId)?.get(kind)));
}

/** Les opérateurs Winorder (alertes de la plateforme). */
export async function platformOperators(): Promise<{ userId: string; email: string }[]> {
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from('platform_admins').select('user_id');
  const out: { userId: string; email: string }[] = [];
  for (const a of data ?? []) {
    const { data: u } = await admin.auth.admin.getUserById(a.user_id);
    const email = parseEmail(u.user?.email ?? '');
    if (email) out.push({ userId: a.user_id, email });
  }
  return out;
}
