/**
 * Adresse web d'un snack (slug) : règles de forme et mots réservés.
 * L'adresse sert dans l'URL (/fr/mon-snack) et servira de sous-domaine (mon-snack.winorder.app) :
 * on réserve donc aussi les noms qu'on ne veut jamais voir pris par un client.
 */

/** Pages et dossiers de la plateforme, plus les noms sensibles d'un sous-domaine. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  // application
  'admin', 'service', 'console', 'account', 'support', 'login', 'logout', 'auth', 'api', 'new', 'modele-carte', 'import', 'demo-template',
  // noms des espaces de connexion (voir src/lib/supabase/space.ts)
  'compte', 'reinit', 'auto',
  // langues et pages du site de la plateforme
  'fr', 'en', 'mentions-legales', 'confidentialite', 'cgv', 'cgu', 'tarifs', 'contact', 'robots', 'sitemap', 'favicon', 'icon',
  // sous-domaines techniques et de confiance
  'www', 'app', 'apps', 'mail', 'email', 'smtp', 'imap', 'ftp', 'cdn', 'static', 'assets', 'media', 'status', 'docs', 'help', 'aide', 'blog',
  'staging', 'preview', 'dev', 'test', 'tests', 'sandbox', 'demo', 'root', 'system', 'null', 'undefined',
  // marque
  'winorder', 'wincom', 'stripe', 'supabase', 'vercel', 'resend',
]);

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,40}$/;

export type SlugVerdict = { ok: true; slug: string } | { ok: false; error: string };

/** Vérifie la FORME et la liste de mots réservés (l'unicité en base se vérifie à part). */
export function validateSlug(raw: unknown): SlugVerdict {
  const slug = typeof raw === 'string' ? raw.trim() : '';
  if (!SLUG_PATTERN.test(slug)) {
    return { ok: false, error: 'Adresse invalide : 2 à 41 caractères, lettres minuscules, chiffres et tirets, sans commencer par un tiret.' };
  }
  if (slug.endsWith('-') || slug.includes('--')) return { ok: false, error: 'Adresse invalide : pas de tiret en fin ni de double tiret.' };
  if (RESERVED_SLUGS.has(slug)) return { ok: false, error: 'Cette adresse est réservée, choisissez-en une autre.' };
  return { ok: true, slug };
}

export const isReservedSlug = (slug: string): boolean => RESERVED_SLUGS.has(slug);
