/**
 * Configuration des domaines, lue dans les variables d'environnement. Aucune clé secrète ici.
 * Module sans dépendance serveur : il est importé par le proxy (qui s'exécute avant les pages).
 *
 *   NEXT_PUBLIC_SITE_URL     adresse principale de la plateforme (marketing, admin, connexion), ex. https://winorder.app
 *   PLATFORM_ROOT_DOMAIN     domaine racine des adresses génériques : monsnack.<ce domaine>, ex. winorder.app
 *   PLATFORM_HOSTS           autres noms de la plateforme (séparés par des virgules), ex. app.winorder.app
 *   PLATFORM_CNAME_TARGETS   cible(s) du CNAME à donner aux snacks (défaut : cname.vercel-dns.com)
 *   PLATFORM_APEX_IPS        adresse(s) IP à donner pour un domaine nu (défaut : 76.76.21.21)
 *   TRUST_FORWARDED_HOST     « 1 » pour lire x-forwarded-host (derrière un proxy de confiance uniquement)
 */

export type DomainConfig = {
  rootDomain: string | null;
  /** Noms (sans port) qui désignent la plateforme elle-même. */
  platformHosts: ReadonlySet<string>;
  /** Adresse de la plateforme (sans « / » final), ou null si inconnue. */
  siteOrigin: string | null;
  /** Hors production : on accepte localhost, *.localhost et les adresses du réseau local. */
  dev: boolean;
  trustForwardedHost: boolean;
  cnameTargets: string[];
  apexIps: string[];
};

type Env = Record<string, string | undefined>;

const clean = (v: string | undefined) => (v ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '').replace(/\.+$/, '');
const list = (v: string | undefined) => (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);

/** Noms de domaine réservés comme sous-domaine générique : ils ne désignent jamais un snack. */
export const RESERVED_LABELS: ReadonlySet<string> = new Set([
  'www', 'app', 'api', 'admin', 'console', 'mail', 'smtp', 'imap', 'pop', 'ftp', 'ns1', 'ns2', 'status', 'docs', 'help', 'support', 'static',
  'assets', 'cdn', 'staging', 'test', 'dev', 'preview', 'login', 'auth', 'billing', 'checkout', 'order', 'autodiscover', 'webmail', 'blog',
]);

export function getDomainConfig(env: Env = process.env): DomainConfig {
  const dev = env.NODE_ENV !== 'production';
  const rootDomain = clean(env.PLATFORM_ROOT_DOMAIN) || null;

  let siteOrigin: string | null = null;
  const rawSite = (env.NEXT_PUBLIC_SITE_URL ?? '').trim();
  if (rawSite) {
    try {
      const u = new URL(rawSite);
      if (u.protocol === 'http:' || u.protocol === 'https:') siteOrigin = u.origin;
    } catch {
      siteOrigin = null;
    }
  }
  if (!siteOrigin && rootDomain) siteOrigin = `https://${rootDomain}`;
  if (!siteOrigin && dev) siteOrigin = 'http://localhost:3210';

  const hosts = new Set<string>();
  if (siteOrigin) hosts.add(new URL(siteOrigin).hostname.toLowerCase());
  if (rootDomain) for (const h of [rootDomain, `www.${rootDomain}`, `app.${rootDomain}`]) hosts.add(h);
  for (const h of list(env.PLATFORM_HOSTS)) hosts.add(clean(h));
  // adresses automatiques de l'hébergeur (déploiements d'aperçu)
  for (const v of [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL]) if (v) hosts.add(clean(v));
  if (dev) for (const h of ['localhost', '127.0.0.1', '::1', '[::1]']) hosts.add(h);
  hosts.delete('');

  const cnameTargets = list(env.PLATFORM_CNAME_TARGETS).map(clean).filter(Boolean);
  const apexIps = list(env.PLATFORM_APEX_IPS);

  return {
    rootDomain,
    platformHosts: hosts,
    siteOrigin,
    dev,
    trustForwardedHost: env.TRUST_FORWARDED_HOST === '1',
    cnameTargets: cnameTargets.length ? cnameTargets : ['cname.vercel-dns.com'],
    apexIps: apexIps.length ? apexIps : ['76.76.21.21'],
  };
}

/** Domaines de la plateforme : un snack ne peut pas les utiliser comme domaine personnalisé. */
export function platformDomains(config: DomainConfig): string[] {
  const out = new Set<string>();
  if (config.rootDomain) out.add(config.rootDomain);
  for (const h of config.platformHosts) if (h.includes('.') && !/^\d+\.\d+\.\d+\.\d+$/.test(h) && !h.includes(':')) out.add(h);
  return [...out];
}
