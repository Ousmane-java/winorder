import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/proxy';
import { SPACE_HEADER, spaceFor } from '@/lib/supabase/space';
import { defaultLocale, isLocale, type Locale } from '@/i18n/config';
import { getDomainConfig } from '@/lib/domains/config';
import { requestHostname, resolveHost, type HostResolution } from '@/lib/domains/host';
import { lookupHost } from '@/lib/domains/lookup';
import { APPLE_PAY_PATH, APPLE_PAY_ROUTE, routeTenantRequest } from '@/lib/domains/routing';

const domainConfig = getDomainConfig();

function pickLocale(request: NextRequest): Locale {
  const header = request.headers.get('accept-language') ?? '';
  const first = header.split(',')[0]?.trim().toLowerCase() ?? '';
  if (first.startsWith('en')) return 'en';
  if (first.startsWith('fr')) return 'fr';
  return defaultLocale;
}

/** Pages du site marketing Winorder : à la racine, sans préfixe de langue. */
const MARKETING_PATHS = new Set(['', 'mentions-legales', 'confidentialite']);

/** Petite page de réponse pour un domaine qui ne mène nulle part (jamais indexée, jamais mise en cache). */
function plain(status: 404 | 503, title: string, text: string): NextResponse {
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>body{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f6f6f4;color:#1b1b1b}main{max-width:28rem;padding:2rem;text-align:center}h1{font-size:1.4rem;margin:0 0 .5rem}p{margin:0;color:#555}</style></head><body><main><h1>${title}</h1><p>${text}</p></main></body></html>`;
  return new NextResponse(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...(status === 503 ? { 'retry-after': '30' } : {}) },
  });
}

/** Domaine d'un snack : on affiche SON site, sans /fr/<nom> visible ; jamais d'espace privé ici. */
function tenantProxy(request: NextRequest, resolution: Extract<HostResolution, { kind: 'tenant' }>): NextResponse {
  const { pathname, search } = request.nextUrl;
  const decision = routeTenantRequest({
    pathname,
    search,
    slug: resolution.slug,
    tenantDefaultLocale: resolution.defaultLocale,
    cookieLocale: request.cookies.get('wo-lang')?.value,
    platformOrigin: domainConfig.siteOrigin,
  });
  switch (decision.type) {
    case 'next':
      return NextResponse.next();
    case 'rewrite': {
      const url = request.nextUrl.clone();
      url.pathname = decision.pathname;
      return NextResponse.rewrite(url);
    }
    case 'redirect': {
      const target = new URL(decision.location, 'http://placeholder.invalid');
      const url = request.nextUrl.clone();
      url.pathname = target.pathname;
      url.search = target.search;
      const response = NextResponse.redirect(url, decision.status);
      if (decision.status === 307) response.headers.set('cache-control', 'private, no-store');
      return response;
    }
    case 'platform-redirect':
      return NextResponse.redirect(decision.url, 307);
    default:
      return plain(404, 'Page introuvable', 'Cette adresse ne mène à aucune page de ce site.');
  }
}

/** Adresse de la plateforme (marketing, espaces privés, /fr/<snack>) : comportement inchangé. */
async function platformProxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const first = pathname.split('/')[1] ?? '';
  // chaque espace (Winorder, chaque snack) a sa propre connexion ; on écrase toujours ce que le navigateur aurait envoyé
  const space = spaceFor(pathname, request.nextUrl.searchParams.get('espace'));
  request.headers.set(SPACE_HEADER, space);

  // Espaces privés : il faut une session valide (la vérification des droits fine se fait dans les pages).
  if (first === 'admin' || first === 'service' || first === 'console' || first === 'account' || first === 'support') {
    const { response, user } = await updateSession(request, space);
    if (!user) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      const redirection = NextResponse.redirect(url);
      // une connexion périmée est effacée ici aussi, sinon elle resterait choisie et la page renverrait toujours à la connexion
      for (const cookie of response.cookies.getAll()) redirection.cookies.set(cookie);
      return redirection;
    }
    return response;
  }

  // « /fr » seul : l'accueil est à la racine. Fait ici, et non par une page /[locale] : celle-ci prenait aussi la place
  // de « /en » une fois en ligne, et l'accueil anglais tournait en boucle.
  if (pathname === '/fr') {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url);
  }

  if (first === 'login' || first === 'auth') return (await updateSession(request, space)).response;
  if (first === 'api') return NextResponse.next();
  if (first === '.well-known') return NextResponse.next();
  if (first === '') {
    // première visite d'un anglophone : on lui propose le site en anglais, sauf s'il a déjà choisi sa langue (cookie posé par le sélecteur FR/EN)
    if (!request.cookies.get('wo-lang') && pickLocale(request) === 'en') {
      const url = request.nextUrl.clone();
      url.pathname = '/en';
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }
  if (MARKETING_PATHS.has(first) || first.startsWith('opengraph-image')) return NextResponse.next();

  // Site public : l'adresse commence toujours par la langue.
  if (!isLocale(first)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${pickLocale(request)}${pathname === '/' ? '' : pathname}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export async function proxy(request: NextRequest) {
  const resolution = await resolveHost(requestHostname(request.headers, domainConfig), domainConfig, lookupHost);

  switch (resolution.kind) {
    case 'platform': {
      // le fichier de vérification Apple Pay est servi sur la plateforme comme sur chaque domaine de snack
      if (request.nextUrl.pathname === APPLE_PAY_PATH) {
        const url = request.nextUrl.clone();
        url.pathname = APPLE_PAY_ROUTE;
        return NextResponse.rewrite(url);
      }
      return platformProxy(request);
    }
    case 'tenant':
      return tenantProxy(request, resolution);
    case 'error':
      return plain(503, 'Service momentanément indisponible', 'Réessayez dans quelques instants.');
    default:
      return plain(404, 'Domaine non relié', 'Ce nom de domaine n’est relié à aucun restaurant pour le moment.');
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest)$).*)'],
};
