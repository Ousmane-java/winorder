/**
 * Recherche d'un nom d'hôte dans la base (fonction `resolve_host`), avec un petit cache en mémoire.
 *
 *   · clé PUBLIQUE uniquement (la fonction ne renvoie que le lien adresse → snack, déjà public) : aucune clé secrète dans le proxy ;
 *   · cache : 60 s pour un hôte connu, 15 s pour un hôte inconnu (un robot qui envoie des noms au hasard ne fait pas
 *     tomber la base) ; le cache est propre à chaque instance du serveur, d'où ces durées courtes ;
 *   · si la base ne répond pas : on réutilise la dernière réponse connue (jusqu'à 10 minutes) ; sans réponse connue,
 *     l'erreur remonte (le proxy répond « service momentanément indisponible », jamais « domaine inconnu »).
 */
import type { HostLookup, LookupHit } from './host';

type Entry = { at: number; hit: LookupHit | null };
const cache = new Map<string, Entry>();
const POSITIVE_MS = 60_000;
const NEGATIVE_MS = 15_000;
const STALE_MS = 10 * 60_000;
const MAX_ENTRIES = 1000;

export type LookupDeps = {
  fetchImpl?: typeof fetch;
  now?: () => number;
  url?: string;
  anonKey?: string;
};

const keyOf = (host: string, root: string | null) => `${host}|${root ?? ''}`;

/** À appeler quand un domaine est ajouté, vérifié ou retiré : l'instance courante l'oublie tout de suite (les autres, sous 60 s). */
export function invalidateHostCache(hostname?: string): void {
  if (!hostname) {
    cache.clear();
    return;
  }
  for (const k of cache.keys()) if (k.startsWith(`${hostname}|`)) cache.delete(k);
}

export function createHostLookup(deps: LookupDeps = {}): HostLookup {
  return async (hostname, root) => {
    const now = deps.now ? deps.now() : Date.now();
    const key = keyOf(hostname, root);
    const cached = cache.get(key);
    if (cached && now - cached.at < (cached.hit ? POSITIVE_MS : NEGATIVE_MS)) return cached.hit;

    const url = deps.url ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = deps.anonKey ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    try {
      if (!url || !anonKey) throw new Error('configuration Supabase absente');
      const res = await (deps.fetchImpl ?? fetch)(`${url.replace(/\/$/, '')}/rest/v1/rpc/resolve_host`, {
        method: 'POST',
        headers: { apikey: anonKey, authorization: `Bearer ${anonKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_host: hostname, p_root: root }),
        cache: 'no-store',
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) throw new Error(`resolve_host ${res.status}`);
      const rows = (await res.json()) as unknown;
      const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
      const hit: LookupHit | null =
        row && typeof row.slug === 'string' && typeof row.kind === 'string'
          ? {
              slug: row.slug,
              kind: row.kind === 'generic' ? 'generic' : 'custom',
              status: typeof row.status === 'string' ? row.status : 'draft',
              defaultLocale: row.default_locale === 'en' ? 'en' : 'fr',
            }
          : null;
      if (cache.size >= MAX_ENTRIES) cache.clear();
      cache.set(key, { at: now, hit });
      return hit;
    } catch (e) {
      if (cached && now - cached.at < STALE_MS) return cached.hit;
      throw e;
    }
  };
}

/** Recherche par défaut (clés de l'environnement). */
export const lookupHost: HostLookup = createHostLookup();
