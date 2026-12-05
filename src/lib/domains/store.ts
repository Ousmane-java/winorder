import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/database.types';
import { getDomainConfig } from './config';

export type DomainRow = Database['public']['Tables']['tenant_domains']['Row'];
export type DomainCheckRow = Database['public']['Tables']['domain_checks']['Row'];

/** Nombre maximum de domaines personnalisés par snack (évite les abus, reste largement suffisant). */
export const MAX_CUSTOM_DOMAINS = 3;

export async function listDomains(tenantId: string): Promise<DomainRow[]> {
  const { data } = await createSupabaseAdminClient().from('tenant_domains').select('*').eq('tenant_id', tenantId).order('kind').order('created_at');
  return data ?? [];
}

/** Tous les domaines de la plateforme avec le nom du snack (console de l'opérateur). */
export async function listAllDomains(): Promise<(DomainRow & { tenant_name: string; tenant_slug: string })[]> {
  const admin = createSupabaseAdminClient();
  const [{ data: rows }, { data: tenants }] = await Promise.all([
    admin.from('tenant_domains').select('*').order('created_at', { ascending: false }),
    admin.from('tenants').select('id, name, slug'),
  ]);
  const byId = new Map((tenants ?? []).map((t) => [t.id, t]));
  return (rows ?? []).map((d) => ({ ...d, tenant_name: byId.get(d.tenant_id)?.name ?? '?', tenant_slug: byId.get(d.tenant_id)?.slug ?? '' }));
}

export async function recentChecks(domainId: string, limit = 5): Promise<DomainCheckRow[]> {
  const { data } = await createSupabaseAdminClient().from('domain_checks').select('*').eq('domain_id', domainId).order('at', { ascending: false }).limit(limit);
  return data ?? [];
}

/**
 * L'adresse générique d'un snack (monsnack.<domaine de la plateforme>) existe dès que le domaine racine est configuré.
 * On en garde une ligne pour la voir dans la console ; elle est « vérifiée » d'emblée (le DNS est celui de la plateforme).
 */
export async function ensureGenericDomain(tenant: { id: string; slug: string }): Promise<DomainRow | null> {
  const { rootDomain } = getDomainConfig();
  if (!rootDomain) return null;
  const domain = `${tenant.slug}.${rootDomain}`;
  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin.from('tenant_domains').select('*').eq('tenant_id', tenant.id).eq('domain', domain).maybeSingle();
  if (existing) return existing;
  const { data } = await admin
    .from('tenant_domains')
    .insert({ tenant_id: tenant.id, domain, kind: 'generic', status: 'verified', verified_at: new Date().toISOString(), hosting_state: 'ok' })
    .select('*')
    .maybeSingle();
  return data;
}
