import { connection } from 'next/server';
import { getSiteIdentity } from '@/lib/data/site-identity';
import { getDomainConfig } from '@/lib/domains/config';
import { requestHostname, resolveHost } from '@/lib/domains/host';
import { lookupHost } from '@/lib/domains/lookup';
import { siteIconUrl } from '@/lib/site-identity';

/** « Ajouter à l'écran d'accueil » : le téléphone du client installe le snack sous son nom et avec son icône. */
export async function GET(request: Request, ctx: RouteContext<'/api/site-manifest/[slug]'>) {
  await connection();
  const { slug } = await ctx.params;
  const site = await getSiteIdentity(slug);
  if (!site) return new Response(null, { status: 404 });
  const locale = new URL(request.url).searchParams.get('l') === 'en' ? 'en' : 'fr';
  // sur le domaine du snack, son nom interne n'apparaît pas dans l'adresse
  const cfg = getDomainConfig();
  const host = await resolveHost(requestHostname(request.headers, cfg), cfg, lookupHost);
  const start = host.kind === 'tenant' ? `/${locale}` : `/${locale}/${slug}`;
  const image = (size: 192 | 512, purpose: 'any' | 'maskable') => ({ src: siteIconUrl(slug, size, site.version), sizes: `${size}x${size}`, type: 'image/png', purpose });
  return new Response(
    JSON.stringify({
      name: site.name,
      short_name: site.name.slice(0, 30),
      lang: locale,
      id: start,
      start_url: start,
      scope: start,
      display: 'standalone',
      background_color: site.bg,
      theme_color: site.bg,
      icons: [image(192, 'any'), image(512, 'any'), image(512, 'maskable')],
    }),
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=3600' } },
  );
}
