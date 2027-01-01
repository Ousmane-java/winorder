/**
 * Nom de domaine saisi par un gérant → forme normalisée, ou refus avec un message en français.
 * Module PUR (aucun accès réseau ni base) : il sert au serveur (actions, proxy) comme aux tests.
 */

export type DomainRefusal = 'empty' | 'invalid' | 'too_long' | 'ip' | 'local' | 'platform' | 'reserved' | 'wildcard';
export type DomainCheck = { ok: true; domain: string } | { ok: false; reason: DomainRefusal; message: string };

/** Fins de domaine réservées à un usage interne ou d'exemple : jamais un site public. */
const LOCAL_SUFFIXES = ['localhost', 'local', 'localdomain', 'internal', 'intranet', 'lan', 'home', 'corp', 'test', 'example', 'invalid', 'onion', 'arpa'];

/** Domaines de l'infrastructure utilisée par Winorder : un snack ne peut pas les posséder. */
const INFRA_SUFFIXES = ['vercel.app', 'vercel.dev', 'vercel.com', 'vercel-dns.com', 'now.sh', 'supabase.co', 'supabase.com', 'stripe.com', 'resend.com', 'resend.dev'];

const REFUSALS: Record<DomainRefusal, string> = {
  empty: 'Indiquez le nom de domaine, par exemple commande.monrestaurant.fr.',
  invalid: 'Ce nom de domaine n’est pas valide. Exemple : commande.monrestaurant.fr (lettres, chiffres et tirets, avec une fin comme .fr ou .com).',
  too_long: 'Ce nom de domaine est trop long.',
  ip: 'Une adresse numérique (IP) n’est pas un nom de domaine. Utilisez un nom comme commande.monrestaurant.fr.',
  local: 'Ce nom est réservé à un usage interne : il ne peut pas servir de site public.',
  platform: 'Ce domaine appartient à Winorder ou à l’un de ses services : choisissez un domaine qui est le vôtre.',
  reserved: 'Ce domaine est réservé : choisissez un domaine qui est le vôtre.',
  wildcard: 'Les adresses avec « * » ne sont pas acceptées : indiquez une adresse précise, par exemple commande.monrestaurant.fr.',
};

const refuse = (reason: DomainRefusal): DomainCheck => ({ ok: false, reason, message: REFUSALS[reason] });

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export type NormalizeOptions = {
  /** Domaines de la plateforme : eux-mêmes et leurs sous-domaines sont refusés. */
  platformDomains?: readonly string[];
};

/** « https://Commande.MonSnack.fr:443/menu?x=1 » → « commande.monsnack.fr ». */
export function normalizeDomain(input: string, options: NormalizeOptions = {}): DomainCheck {
  let raw = (input ?? '').trim();
  if (!raw) return refuse('empty');
  if (raw.length > 400) return refuse('too_long');
  if (raw.includes('*')) return refuse('wildcard');

  // on retire ce qu'un gérant colle souvent : protocole, identifiants, chemin, requête, port, point final
  raw = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  raw = raw.split(/[/?#\\]/)[0] ?? '';
  raw = raw.replace(/^[^@]*@/, '');
  if (raw.startsWith('[')) return refuse('ip'); // adresse IPv6
  raw = raw.replace(/:\d*$/, '');
  raw = raw.replace(/\.+$/, '');
  if (!raw) return refuse('empty');
  if (/\s/.test(raw) || raw.includes('_') || raw.includes(':')) return refuse('invalid');

  // les noms accentués (IDN) deviennent leur forme technique (punycode)
  let host: string;
  try {
    host = new URL(`http://${raw}`).hostname.toLowerCase();
  } catch {
    return refuse('invalid');
  }
  host = host.replace(/\.+$/, '');
  if (host.length > 253) return refuse('too_long');
  if (IPV4.test(host)) return refuse('ip');

  const labels = host.split('.');
  if (labels.length < 2) return labels[0] === 'localhost' ? refuse('local') : refuse('invalid');
  if (!labels.every((l) => LABEL.test(l))) return refuse('invalid');
  const tld = labels[labels.length - 1]!;
  // une fin de domaine est faite de lettres (ou « xn-- » pour les accents), jamais de chiffres seuls
  if (!/^([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(tld)) return refuse('invalid');

  const endsWith = (suffix: string) => host === suffix || host.endsWith(`.${suffix}`);
  if (LOCAL_SUFFIXES.some(endsWith)) return refuse('local');
  if (INFRA_SUFFIXES.some(endsWith)) return refuse('platform');
  for (const p of options.platformDomains ?? []) {
    const d = p.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
    if (d && endsWith(d)) return refuse('platform');
  }
  return { ok: true, domain: host };
}

/** Deuxièmes niveaux connus : « monsnack.co.uk » est un domaine nu, « commande.monsnack.co.uk » un sous-domaine. */
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'gouv', 'asso', 'ac', 'edu', 'ltd', 'plc']);

/** Le « domaine nu » (monsnack.fr) a besoin d'enregistrements différents d'un sous-domaine (commande.monsnack.fr). */
export function isApexDomain(domain: string): boolean {
  const labels = domain.split('.');
  if (labels.length <= 2) return true;
  if (labels.length === 3 && labels[2]!.length === 2 && SECOND_LEVEL.has(labels[1]!)) return true;
  return false;
}

/** La « zone » du domaine, celle que le gérant retrouve chez son hébergeur de domaine : commande.monsnack.fr → monsnack.fr. */
export function zoneOf(domain: string): string {
  const labels = domain.split('.');
  const keep = labels.length >= 3 && labels[labels.length - 1]!.length === 2 && SECOND_LEVEL.has(labels[labels.length - 2]!) ? 3 : 2;
  return labels.slice(-keep).join('.');
}

/** Nom d'un enregistrement relatif à la zone : (« commande.monsnack.fr », « monsnack.fr ») → « commande » ; le domaine nu → « @ ». */
export function relativeName(host: string, zone: string): string {
  if (host === zone) return '@';
  return host.endsWith(`.${zone}`) ? host.slice(0, host.length - zone.length - 1) : host;
}
