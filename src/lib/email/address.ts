import { oneLine } from './escape';

/**
 * Adresse e-mail « stricte » : ASCII seulement, une seule adresse, pas de nom, pas de virgule, pas d'espace,
 * pas de retour à la ligne (c'est ainsi qu'on injecte des en-têtes dans un e-mail). Renvoie l'adresse en minuscules, ou null.
 */
const LOCAL = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function parseEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (s.length < 6 || s.length > 254) return null;
  const parts = s.split('@');
  if (parts.length !== 2) return null;
  const [local, domain] = parts as [string, string];
  if (!LOCAL.test(local) || local.includes('..')) return null;
  const labels = domain.split('.');
  if (labels.length < 2 || labels.some((l) => !LABEL.test(l))) return null;
  if (!/^[a-z]{2,24}$/.test(labels[labels.length - 1]!)) return null;
  return s;
}

/** « marie.dupont@gmail.com » → « m***@gmail.com » (le journal de la console n'affiche jamais l'adresse entière). */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at < 1) return '***';
  return `${email[0]}***${email.slice(at)}`;
}

/** Nom d'affichage sûr pour l'en-tête « De » : pas de guillemets, de chevrons, d'arobase ni de retour à la ligne. */
export function sanitizeDisplayName(name: unknown, fallback = 'Winorder'): string {
  const clean = oneLine(name, 60).replace(/["<>@\\,;:()[\]]/g, '').trim();
  return clean || fallback;
}

/** Objet sûr : une seule ligne, longueur bornée. */
export const sanitizeSubject = (subject: unknown): string => oneLine(subject, 200) || 'Winorder';

/** Extrait l'adresse d'une valeur « Nom <adresse> » ou « adresse ». */
export function extractAddress(from: string): string | null {
  const m = from.match(/<([^<>]+)>\s*$/);
  return parseEmail(m ? m[1] : from);
}

/** En-tête « De » : « Nom du snack via Winorder <adresse d'envoi> » ; l'adresse vient toujours de la configuration, jamais d'une saisie. */
export function buildFrom(configuredFrom: string | undefined, tenantName: string | null): string | null {
  if (!configuredFrom) return null;
  const address = extractAddress(configuredFrom);
  if (!address) return null;
  const configuredName = configuredFrom.includes('<') ? sanitizeDisplayName(configuredFrom.split('<')[0], 'Winorder') : 'Winorder';
  const name = tenantName ? `${sanitizeDisplayName(tenantName, 'Restaurant')} via Winorder` : configuredName;
  return `${name} <${address}>`;
}
