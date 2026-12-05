import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { getDomainConfig } from '@/lib/domains/config';
import { requestHostname, resolveHost } from '@/lib/domains/host';
import { lookupHost } from '@/lib/domains/lookup';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

const pair = (base: string, fr: string, en: string, priority: number, changeFrequency: 'weekly' | 'monthly' | 'yearly'): MetadataRoute.Sitemap => [
  { url: `${base}${fr}`, changeFrequency, priority, alternates: { languages: { fr: `${base}${fr}`, en: `${base}${en}` } } },
  { url: `${base}${en}`, changeFrequency, priority, alternates: { languages: { fr: `${base}${fr}`, en: `${base}${en}` } } },
];

/**
 * Plan du site PAR domaine :
 *   · sur le domaine d'un snack : seulement les pages de CE snack (avec ses adresses courtes) ;
 *   · sur la plateforme : le site Winorder + les snacks en ligne qui n'ont PAS leur propre domaine (les autres sont
 *     indexés sur leur domaine : on ne duplique pas).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const cfg = getDomainConfig();
  const h = await headers();
  const resolution = await resolveHost(requestHostname(h, cfg), cfg, lookupHost);

  if (resolution.kind === 'tenant') {
    const proto = h.get('x-forwarded-proto') === 'http' || (cfg.dev && h.get('x-forwarded-proto') !== 'https') ? 'http' : 'https';
    const origin = `${proto}://${h.get('host') ?? resolution.domain}`;
    const admin = createSupabaseAdminClient();
    const { data: tenant } = await admin.from('tenants').select('status, is_demo').eq('slug', resolution.slug).maybeSingle();
    if (!tenant || tenant.status !== 'live' || tenant.is_demo) return [];
    return pair(origin, '/fr', '/en', 1, 'weekly');
  }

  const base = cfg.siteOrigin ?? 'http://localhost:3210';
  const marketing = [...pair(base, '/', '/en', 1, 'monthly'), ...pair(base, '/mentions-legales', '/en/legal-notice', 0.2, 'yearly'), ...pair(base, '/confidentialite', '/en/privacy', 0.2, 'yearly')];

  try {
    const admin = createSupabaseAdminClient();
    const [{ data: tenants }, { data: owned }] = await Promise.all([
      admin.from('tenants').select('id, slug').eq('status', 'live').eq('is_demo', false),
      admin.from('tenant_domains').select('tenant_id').eq('kind', 'custom').eq('status', 'verified'),
    ]);
    const hasOwnDomain = new Set((owned ?? []).map((d) => d.tenant_id));
    const snacks = (tenants ?? []).filter((t) => !hasOwnDomain.has(t.id)).flatMap((t) => pair(base, `/fr/${t.slug}`, `/en/${t.slug}`, 0.8, 'weekly'));
    return [...marketing, ...snacks];
  } catch {
    return marketing; // une panne de base ne doit pas casser le plan du site
  }
}
