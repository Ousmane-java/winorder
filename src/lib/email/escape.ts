/** Échappement HTML : TOUTE donnée injectée dans un e-mail (nom de snack, de produit…) passe par ici. */
const MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"'`]/g, (c) => MAP[c]!);
}

// Caractères de contrôle (dont les retours à la ligne et les séparateurs Unicode de ligne) : écrits en chaînes pour rester lisibles.
const CONTROL = new RegExp('[\\u0000-\\u001F\\u007F\\u2028\\u2029]+', 'g');
const UNSAFE_URL = new RegExp('[\\u0000-\\u0020\\u007F\\u2028\\u2029<>"\']');

/** Texte « une ligne » : sans retours à la ligne ni caractères de contrôle, longueur bornée. */
export function oneLine(value: unknown, max = 120): string {
  return String(value ?? '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** N'accepte que http(s), sans espace ni caractère de contrôle ; sinon renvoie null (jamais de javascript:). */
export function safeUrl(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s || s.length > 2000 || UNSAFE_URL.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}
