/**
 * L'identité d'un snack dans le navigateur : icône d'onglet, icône sur l'écran d'accueil du téléphone, aperçu de lien.
 * Module pur (aucun accès réseau) : le site d'un snack ne montre que SA marque, jamais celle de la plateforme.
 */
export const ICON_SIZES = [32, 180, 192, 512] as const;
export type IconSize = (typeof ICON_SIZES)[number];

/** Initiale affichée quand le snack n'a pas de logo (même règle que le logo de l'en-tête). */
export function initialOf(name: string): string {
  return (Array.from(name.trim())[0] ?? '?').toUpperCase();
}

/** Change dès que le logo, la couleur ou le nom changent : le navigateur redemande alors l'icône au lieu de garder l'ancienne. */
export function identityVersion(parts: (string | null | undefined)[]): string {
  let h = 5381;
  for (const ch of parts.map((p) => p ?? '').join('|')) h = ((h * 33) ^ ch.codePointAt(0)!) >>> 0;
  return h.toString(36);
}

export const siteIconUrl = (slug: string, size: IconSize, version: string) => `/api/site-icon/${slug}?s=${size}&v=${version}`;
export const shareImageUrl = (slug: string, version: string) => `/api/site-icon/${slug}?s=share&v=${version}`;
export const siteManifestUrl = (slug: string, locale: string, version: string) => `/api/site-manifest/${slug}?l=${locale}&v=${version}`;
