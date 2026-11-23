import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/proxy';
import { defaultLocale, isLocale, type Locale } from '@/i18n/config';

function pickLocale(request: NextRequest): Locale {
  const header = request.headers.get('accept-language') ?? '';
  const first = header.split(',')[0]?.trim().toLowerCase() ?? '';
  if (first.startsWith('en')) return 'en';
  if (first.startsWith('fr')) return 'fr';
  return defaultLocale;
}

/** Pages du site marketing Winorder : à la racine, sans préfixe de langue. */
const MARKETING_PATHS = new Set(['', 'mentions-legales', 'confidentialite']);

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const first = pathname.split('/')[1] ?? '';

  // Espaces privés : il faut une session valide (la vérification des droits fine se fait dans les pages).
  if (first === 'admin' || first === 'service' || first === 'console' || first === 'account' || first === 'support') {
    const { response, user } = await updateSession(request);
    if (!user) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
    return response;
  }

  if (first === 'login' || first === 'auth') return (await updateSession(request)).response;
  if (first === 'api') return NextResponse.next();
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

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest)$).*)'],
};
