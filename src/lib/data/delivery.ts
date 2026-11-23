/** Plateformes de livraison vers lesquelles le site d'un snack peut renvoyer. */
export const PLATFORMS = ['uber_eats', 'deliveroo', 'just_eat', 'glovo', 'wolt', 'other'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_NAMES: Record<Exclude<Platform, 'other'>, string> = {
  uber_eats: 'Uber Eats',
  deliveroo: 'Deliveroo',
  just_eat: 'Just Eat',
  glovo: 'Glovo',
  wolt: 'Wolt',
};

export type DeliveryLink = { platform: Platform; url: string; label?: string };

/** Nom affiché pour un lien (le nom de la plateforme, ou le libellé saisi pour « autre »). */
export const platformName = (l: DeliveryLink): string => (l.platform === 'other' ? l.label || 'Livraison' : PLATFORM_NAMES[l.platform]);

/** Une adresse de livraison n'est acceptée qu'en https, sans identifiants, sans caractères de contrôle. */
export function isSafeHttpsUrl(raw: string): boolean {
  if (raw.length > 500 || /[\u0000-\u001f\u007f\s]/.test(raw)) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.');
  } catch {
    return false;
  }
}

/** Lit la colonne JSON de la base en ne gardant que des liens valides (jamais de javascript:, http:, etc.). */
export function parseDeliveryLinks(raw: unknown): DeliveryLink[] {
  if (!Array.isArray(raw)) return [];
  const out: DeliveryLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const v = item as Record<string, unknown>;
    const platform = PLATFORMS.find((p) => p === v.platform);
    const url = typeof v.url === 'string' ? v.url.trim() : '';
    if (!platform || !isSafeHttpsUrl(url)) continue;
    const label = typeof v.label === 'string' ? v.label.trim().slice(0, 40) : '';
    out.push({ platform, url, ...(platform === 'other' && label ? { label } : {}) });
    if (out.length >= 6) break;
  }
  return out;
}
