/**
 * Nom d'hôte de la requête → qui répond : la plateforme, un snack, ou personne.
 *
 * Règle de sécurité n°1 : on ne fait JAMAIS confiance à un nom d'hôte reçu. Il n'est reconnu que s'il figure dans une liste
 * blanche : la configuration (noms de la plateforme) ou la base de données (domaines vérifiés d'un snack).
 * Module PUR : la recherche en base est passée en paramètre, ce qui permet de tout tester sans serveur.
 */
import { RESERVED_LABELS, type DomainConfig } from './config';

export type LookupHit = { slug: string; kind: 'generic' | 'custom'; status: string; defaultLocale: 'fr' | 'en' };
/** Cherche un hôte dans la base. Renvoie null si inconnu, lève une erreur si la base est injoignable. */
export type HostLookup = (hostname: string, root: string | null) => Promise<LookupHit | null>;

export type HostResolution =
  | { kind: 'platform' }
  | { kind: 'tenant'; slug: string; source: 'generic' | 'custom'; domain: string; status: string; defaultLocale: 'fr' | 'en' }
  | { kind: 'unknown' }
  | { kind: 'error' };

/** « Monsnack.fr:3210 » → « monsnack.fr ». Renvoie null pour une valeur douteuse (espaces, chemin, identifiants…). */
export function hostnameFromHeader(value: string | null | undefined): string | null {
  if (!value) return null;
  const first = value.split(',')[0]!.trim().toLowerCase();
  if (!first || first.length > 260) return null;
  if (/[\s/\\@?#]/.test(first)) return null;
  const bracket = first.match(/^\[([0-9a-f:.]+)\](?::\d+)?$/);
  if (bracket) return `[${bracket[1]}]`;
  const host = first.replace(/:\d+$/, '').replace(/\.+$/, '');
  if (!host || host.includes(':')) return null;
  if (!/^[a-z0-9._-]+$/.test(host)) return null;
  return host;
}

/** Lit le nom d'hôte d'une requête (en-têtes Headers). x-forwarded-host n'est lu que si la configuration l'autorise. */
export function requestHostname(headers: { get(name: string): string | null }, config: DomainConfig): string | null {
  const forwarded = config.trustForwardedHost ? hostnameFromHeader(headers.get('x-forwarded-host')) : null;
  return forwarded ?? hostnameFromHeader(headers.get('host'));
}

const SLUG_LABEL = /^[a-z0-9][a-z0-9-]{1,40}$/;

/** Domaine racine à utiliser pour reconnaître une adresse générique (`slug.<racine>`), ou null. */
export function genericRootFor(hostname: string, config: DomainConfig): string | null {
  if (config.rootDomain && hostname.endsWith(`.${config.rootDomain}`)) return config.rootDomain;
  if (config.dev && hostname.endsWith('.localhost')) return 'localhost';
  return null;
}

const isPrivateNetworkHost = (h: string) => /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.startsWith('[');

export async function resolveHost(hostname: string | null, config: DomainConfig, lookup: HostLookup): Promise<HostResolution> {
  if (!hostname) return { kind: 'unknown' };
  if (config.platformHosts.has(hostname)) return { kind: 'platform' };

  const root = genericRootFor(hostname, config);
  if (root) {
    const label = hostname.slice(0, hostname.length - root.length - 1);
    // un sous-domaine générique ne contient qu'un seul niveau, valide, et jamais un nom réservé
    if (label.includes('.') || !SLUG_LABEL.test(label) || RESERVED_LABELS.has(label)) return { kind: 'unknown' };
  }

  let hit: LookupHit | null;
  try {
    hit = await lookup(hostname, root);
  } catch {
    return { kind: 'error' };
  }
  if (hit) return { kind: 'tenant', slug: hit.slug, source: hit.kind, domain: hostname, status: hit.status, defaultLocale: hit.defaultLocale };

  // développement : l'ordinateur ou le téléphone du réseau local (192.168.x.x…) ouvre la plateforme comme d'habitude
  if (config.dev && isPrivateNetworkHost(hostname)) return { kind: 'platform' };
  return { kind: 'unknown' };
}
