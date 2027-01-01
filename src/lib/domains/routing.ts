/**
 * Que faire d'une requête arrivée sur le domaine d'UN snack ? Module PUR (aucun accès réseau), testé à part.
 *
 * Adresses publiques d'un snack sur son domaine :
 *   monsnack.fr/fr                 → /fr/<slug>
 *   monsnack.fr/fr/checkout        → /fr/<slug>/checkout
 *   monsnack.fr/fr/order/<jeton>   → /fr/<slug>/order/<jeton>
 * La langue reste visible (/fr, /en), le nom interne du snack ne l'est plus.
 *
 * Sécurité :
 *   · le snack est TOUJOURS celui du domaine (jamais lu dans l'adresse) : impossible d'afficher un autre snack ici ;
 *   · les espaces privés (admin, console, connexion, service, compte, support) ne sont jamais servis ici : renvoi vers
 *     l'adresse de la plateforme, lue dans la configuration (jamais dans la requête) → pas de redirection ouverte ;
 *   · toute adresse de redirection est reconstruite segment par segment (jamais recopiée telle quelle).
 */
import { defaultLocale, isLocale, type Locale } from '@/i18n/config';

export type RouteDecision =
  | { type: 'next' }
  | { type: 'rewrite'; pathname: string }
  | { type: 'redirect'; location: string; status: 307 | 308 }
  | { type: 'platform-redirect'; url: string }
  | { type: 'not-found' };

export const PRIVATE_SEGMENTS: ReadonlySet<string> = new Set(['admin', 'service', 'console', 'account', 'support', 'login', 'auth']);

/** Seules ces routes d'API sont utiles à un site de snack (suivi de commande, état du service). */
const API_ALLOWED = new Set(['orders', 'service', 'site-icon', 'site-manifest']);

/** Fichier de vérification d'Apple Pay : doit être servi sur CHAQUE domaine, quel que soit le snack. */
export const APPLE_PAY_PATH = '/.well-known/apple-developer-merchantid-domain-association';
export const APPLE_PAY_ROUTE = '/api/domains/apple-pay-association';

export type TenantRouteInput = {
  pathname: string;
  search: string;
  slug: string;
  tenantDefaultLocale: Locale;
  /** Langue choisie par le visiteur (cookie du sélecteur FR/EN), si elle existe. */
  cookieLocale?: string | null;
  /** Adresse de la plateforme (https://winorder.app), ou null si inconnue. */
  platformOrigin: string | null;
};

const SUB_ROUTES = new Set(['checkout', 'order']);

export function routeTenantRequest(input: TenantRouteInput): RouteDecision {
  const { pathname, search, slug, platformOrigin } = input;
  if (pathname.includes('\\') || pathname.includes('..') || pathname.includes('%2e%2e') || pathname.includes('%2E%2E')) return { type: 'not-found' };

  const segs = pathname.split('/').filter(Boolean);
  const first = segs[0] ?? '';
  const q = search && search !== '?' ? search : '';
  const locale: Locale = isLocale(input.cookieLocale ?? '') ? (input.cookieLocale as Locale) : isLocale(input.tenantDefaultLocale) ? input.tenantDefaultLocale : defaultLocale;
  const join = (parts: string[]) => `/${parts.join('/')}`;

  if (pathname === APPLE_PAY_PATH) return { type: 'rewrite', pathname: APPLE_PAY_ROUTE };
  if (first === '.well-known') return { type: 'not-found' };

  if (PRIVATE_SEGMENTS.has(first)) {
    if (!platformOrigin) return { type: 'not-found' };
    return { type: 'platform-redirect', url: `${platformOrigin.replace(/\/$/, '')}${join(segs)}${q}` };
  }

  if (first === 'api') {
    return API_ALLOWED.has(segs[1] ?? '') ? { type: 'next' } : { type: 'not-found' };
  }

  if (!first) return { type: 'redirect', location: `/${locale}${q}`, status: 307 };

  if (!isLocale(first)) return { type: 'redirect', location: `${join([locale, ...segs])}${q}`, status: 307 };

  const rest = segs.slice(1);
  // ancienne forme /fr/<slug>/… : on la ramène à l'adresse propre du domaine
  if (rest[0] === slug && (rest.length === 1 || SUB_ROUTES.has(rest[1] ?? ''))) {
    return { type: 'redirect', location: `${join([first, ...rest.slice(1)])}${q}`, status: 308 };
  }
  return { type: 'rewrite', pathname: join([first, slug, ...rest]) };
}
