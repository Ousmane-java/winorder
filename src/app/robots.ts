import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { getSiteData } from '@/lib/data/site';
import { getDomainConfig } from '@/lib/domains/config';
import { requestHostname, resolveHost } from '@/lib/domains/host';
import { lookupHost } from '@/lib/domains/lookup';

/**
 * robots.txt PAR domaine : la plateforme a le sien, chaque snack a le sien (sur son domaine, on n'expose que son site).
 * Le nom d'hôte n'est jamais cru tel quel : il doit être reconnu (configuration ou domaine vérifié) pour être utilisé.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const cfg = getDomainConfig();
  const h = await headers();
  const hostname = requestHostname(h, cfg);
  const resolution = await resolveHost(hostname, cfg, lookupHost);

  if (resolution.kind === 'tenant') {
    const proto = h.get('x-forwarded-proto') === 'http' || (cfg.dev && h.get('x-forwarded-proto') !== 'https') ? 'http' : 'https';
    const origin = `${proto}://${h.get('host') ?? resolution.domain}`;
    const data = await getSiteData(resolution.slug);
    // les snacks de démonstration ne doivent jamais apparaître dans Google
    if (data?.tenant.isDemo) return { rules: [{ userAgent: '*', disallow: '/' }] };
    return {
      rules: [{ userAgent: '*', allow: '/', disallow: ['/api', '/fr/checkout', '/en/checkout', '/fr/order', '/en/order'] }],
      sitemap: `${origin}/sitemap.xml`,
    };
  }

  const base = cfg.siteOrigin ?? 'http://localhost:3210';
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/service', '/console', '/account', '/support', '/login', '/api'] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
