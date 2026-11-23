export const locales = ['fr', 'en'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'fr';

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

/** Texte bilingue stocké en base : {"fr": "...", "en": "..."} */
export type Localized = { fr: string; en?: string };

/** Renvoie le texte dans la langue demandée, sinon le français. */
export function loc(value: Localized | null | undefined, locale: Locale): string {
  if (!value) return '';
  return (locale === 'en' ? value.en : value.fr) || value.fr || '';
}
