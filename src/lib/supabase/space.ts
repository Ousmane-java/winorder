/**
 * Plusieurs comptes dans le même navigateur : chaque « espace » a son propre cookie de session.
 *  - Winorder (la console) ;
 *  - un par snack (administration, écran de service, aide) ;
 *  - « compte » : le choix du snack, pour une personne qui en gère plusieurs ;
 *  - « reinit » : le lien « mot de passe oublié » ou d’invitation, pour ne jamais écraser une connexion en cours.
 * C’est l’ADRESSE de la page qui dit dans quel espace on est. Les droits, eux, sont toujours vérifiés côté serveur :
 * ces règles choisissent seulement lequel de SES propres cookies le navigateur utilise.
 * Module sans dépendance : il sert au serveur, au proxy et au navigateur.
 */
export type Space = 'winorder' | 'compte' | 'reinit' | 'auto' | `snack:${string}`;

export const SPACE_HEADER = 'x-wo-espace';
export const WINORDER_COOKIE = 'wo-winorder';
export const ACCOUNT_COOKIE = 'wo-compte';
export const RESET_COOKIE = 'wo-reinit';
export const snackCookie = (slug: string) => `wo-snack-${slug}`;
/** Au-delà, les cookies deviendraient trop lourds pour le serveur (environ 1,2 Ko par connexion). */
export const MAX_SESSIONS = 8;

/** Réglages communs au serveur, au proxy et au navigateur : ils doivent être identiques partout. */
export const sessionOptions = (name: string) => ({ cookieOptions: { name }, cookies: { encode: 'tokens-only' as const } });

const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const SESSION_COOKIE = /^(wo-(?:winorder|compte|reinit|snack-[a-z0-9-]+))(?:\.\d+)?$/;

function fromValue(value: string | null | undefined): Space {
  if (value === 'winorder' || value === 'compte' || value === 'reinit' || value === 'auto') return value;
  return value && SLUG.test(value) ? `snack:${value}` : 'auto';
}

/** Espace d’une page : d’après son chemin, ou d’après « ?espace= » pour les pages communes (compte, code de sécurité). */
export function spaceFor(pathname: string, param?: string | null): Space {
  const [, first, second] = pathname.split('/');
  if (first === 'console') return 'winorder';
  if ((first === 'admin' || first === 'service' || first === 'support') && second && SLUG.test(second)) return `snack:${second}`;
  if (first === 'auth' && ['forgot', 'callback', 'confirm', 'reset'].includes(second ?? '')) return 'reinit';
  return fromValue(param);
}

/** Relit l’espace transmis par le proxy. */
export function parseSpace(value: string | null | undefined): Space {
  if (value?.startsWith('snack:')) return fromValue(value.slice(6));
  return fromValue(value);
}

export function spaceParam(space: Space): string | null {
  if (space === 'auto') return null;
  return space.startsWith('snack:') ? space.slice(6) : space;
}

/** Ajoute « ?espace= » à une adresse, pour que la page suivante reste sur le même compte. */
export function withSpace(path: string, space: Space): string {
  const value = spaceParam(space);
  if (!value) return path;
  const url = new URL(path, 'http://interne.invalid');
  url.searchParams.set('espace', value);
  return url.pathname + url.search + url.hash;
}

/** Page d’accueil d’un espace. */
export function homeOf(space: Space): string {
  if (space === 'winorder') return '/console';
  if (space === 'compte') return '/admin?espace=compte';
  return space.startsWith('snack:') ? `/admin/${space.slice(6)}` : '/admin';
}

/** Les connexions présentes, d’après les noms de cookies (une session longue est découpée en « nom.0 », « nom.1 »). */
export function sessionNames(cookieNames: string[]): string[] {
  return [...new Set(cookieNames.map((n) => SESSION_COOKIE.exec(n)?.[1]).filter((n): n is string => Boolean(n)))];
}

/** Quel cookie de session utiliser dans cet espace ? */
export function cookieFor(space: Space, cookieNames: string[]): string {
  const present = sessionNames(cookieNames);
  if (space === 'winorder') return WINORDER_COOKIE;
  if (space === 'compte') return ACCOUNT_COOKIE;
  if (space === 'reinit') return RESET_COOKIE;
  if (space.startsWith('snack:')) {
    const own = snackCookie(space.slice(6));
    // personne n’est connecté sur ce snack : Winorder peut le configurer avec sa propre connexion
    return !present.includes(own) && present.includes(WINORDER_COOKIE) ? WINORDER_COOKIE : own;
  }
  if (present.includes(WINORDER_COOKIE)) return WINORDER_COOKIE;
  if (present.includes(ACCOUNT_COOKIE)) return ACCOUNT_COOKIE;
  return present.find((n) => n.startsWith('wo-snack-')) ?? WINORDER_COOKIE;
}

export type LoginSnack = { slug: string; role: 'manager' | 'staff' };

/** Après le mot de passe : dans quels espaces ouvrir la session, et où aller. */
export function loginTargets({ operator, snacks, next }: { operator: boolean; snacks: LoginSnack[]; next: string }): { cookies: string[]; next: string; space: Space } {
  const url = new URL(next, 'http://interne.invalid');
  const param = url.searchParams.get('espace');
  if (operator) {
    // jamais vers une page d’un autre espace « compte » : on tournerait en rond sur la connexion
    const dest = url.pathname === '/admin' ? '/console' : url.pathname === '/account' ? withSpace(next, 'winorder') : next;
    return { cookies: [WINORDER_COOKIE], next: dest, space: 'winorder' };
  }
  const asked = spaceFor(url.pathname, param);
  const wanted = snacks.find((s) => asked === `snack:${s.slug}`);
  if (wanted) return { cookies: [snackCookie(wanted.slug)], next, space: `snack:${wanted.slug}` };
  const [only] = snacks;
  if (only && snacks.length === 1) {
    const space: Space = `snack:${only.slug}`;
    const home = only.role === 'staff' ? `/service/${only.slug}` : `/admin/${only.slug}`;
    return { cookies: [snackCookie(only.slug)], next: url.pathname === '/account' ? withSpace(next, space) : home, space };
  }
  return { cookies: [ACCOUNT_COOKIE, ...snacks.slice(0, MAX_SESSIONS - 1).map((s) => snackCookie(s.slug))], next: homeOf('compte'), space: 'compte' };
}
