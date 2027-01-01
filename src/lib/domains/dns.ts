/**
 * Vérification DNS d'un domaine personnalisé : deux preuves distinctes.
 *   1. PROPRIÉTÉ : un enregistrement TXT secret `_winorder-verify.<domaine>` = `winorder-verify=<jeton>` (seul celui qui contrôle
 *      le DNS peut le publier : personne ne peut « voler » le domaine d'un autre) ;
 *   2. ROUTAGE : le domaine pointe bien vers la plateforme (CNAME pour un sous-domaine, adresse IP pour un domaine nu).
 * Le résolveur DNS est injecté : en production il interroge de vrais serveurs, dans les tests c'est un faux.
 */
import { isApexDomain } from './normalize';

export const VERIFY_PREFIX = '_winorder-verify';
export const verifyHost = (domain: string) => `${VERIFY_PREFIX}.${domain}`;
export const verifyValue = (token: string) => `winorder-verify=${token}`;

export interface DnsResolver {
  resolveTxt(host: string): Promise<string[][]>;
  resolveCname(host: string): Promise<string[]>;
  resolve4(host: string): Promise<string[]>;
}

export type DnsTarget = { cnameTargets: string[]; apexIps: string[] };

export type DnsReport = {
  ok: boolean;
  txt: { state: 'ok' | 'missing' | 'mismatch' | 'error'; host: string; expected: string; found: string[] };
  routing: { state: 'ok' | 'missing' | 'wrong' | 'error'; type: 'cname' | 'a'; expected: string[]; found: string[] };
  /** Messages en français, prêts à être affichés au gérant. */
  messages: string[];
  /** Résumé court pour le journal des vérifications. */
  detail: string;
};

const NOT_FOUND = new Set(['ENODATA', 'ENOTFOUND', 'NXDOMAIN', 'NODATA']);
const code = (e: unknown) => (typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code) : '');
const norm = (v: string) => v.trim().toLowerCase().replace(/\.+$/, '');

/** Résolveur réel : serveurs publics (pas de cache local périmé), ou ceux de DNS_SERVERS. Chargé à la demande (Node uniquement). */
export async function createNodeResolver(servers?: string[]): Promise<DnsResolver> {
  const { Resolver } = await import('node:dns/promises');
  const resolver = new Resolver({ timeout: 4000, tries: 2 });
  const list = servers && servers.length ? servers : (process.env.DNS_SERVERS ?? '1.1.1.1,8.8.8.8').split(',').map((s) => s.trim()).filter(Boolean);
  try {
    resolver.setServers(list);
  } catch {
    /* serveurs invalides : on garde ceux du système */
  }
  return {
    resolveTxt: (h) => resolver.resolveTxt(h),
    resolveCname: (h) => resolver.resolveCname(h),
    resolve4: (h) => resolver.resolve4(h),
  };
}

async function safe<T>(fn: () => Promise<T>, empty: T): Promise<{ value: T; state: 'ok' | 'empty' | 'error' }> {
  try {
    return { value: await fn(), state: 'ok' };
  } catch (e) {
    return { value: empty, state: NOT_FOUND.has(code(e)) ? 'empty' : 'error' };
  }
}

export async function checkDomainDns(domain: string, token: string, target: DnsTarget, resolver: DnsResolver): Promise<DnsReport> {
  const messages: string[] = [];

  // 1. preuve de propriété
  const host = verifyHost(domain);
  const expected = verifyValue(token);
  const txtRes = await safe(() => resolver.resolveTxt(host), [] as string[][]);
  const found = txtRes.value.map((chunks) => chunks.join('').trim());
  let txtState: DnsReport['txt']['state'];
  if (txtRes.state === 'error') txtState = 'error';
  else if (found.includes(expected)) txtState = 'ok';
  else if (found.length === 0) txtState = 'missing';
  else txtState = 'mismatch';

  if (txtState === 'ok') messages.push('Preuve de propriété trouvée : le domaine est bien le tien.');
  else if (txtState === 'missing') messages.push(`Enregistrement de vérification introuvable. Ajoutez un enregistrement TXT nommé « ${host} » avec la valeur « ${expected} ».`);
  else if (txtState === 'mismatch') messages.push(`L'enregistrement TXT « ${host} » existe mais sa valeur ne correspond pas. Remplacez-la par « ${expected} ».`);
  else messages.push('Impossible de lire le DNS pour le moment (service de noms injoignable). Réessayez dans quelques minutes.');

  // 2. routage vers la plateforme
  const apex = isApexDomain(domain);
  const targets = target.cnameTargets.map(norm);
  const ips = new Set(target.apexIps);
  let routing: DnsReport['routing'];

  const a = await safe(() => resolver.resolve4(domain), [] as string[]);
  if (apex) {
    const foundIps = a.value;
    const state: DnsReport['routing']['state'] = a.state === 'error' ? 'error' : foundIps.some((ip) => ips.has(ip)) ? 'ok' : foundIps.length === 0 ? 'missing' : 'wrong';
    routing = { state, type: 'a', expected: target.apexIps, found: foundIps };
  } else {
    const c = await safe(() => resolver.resolveCname(domain), [] as string[]);
    const cnames = c.value.map(norm);
    const viaA = a.value.some((ip) => ips.has(ip)); // hébergeurs de DNS qui « aplatissent » le CNAME
    const state: DnsReport['routing']['state'] =
      c.state === 'error' && a.state === 'error' ? 'error' : cnames.some((x) => targets.includes(x)) || viaA ? 'ok' : cnames.length === 0 && a.value.length === 0 ? 'missing' : 'wrong';
    routing = { state, type: 'cname', expected: target.cnameTargets, found: cnames.length ? cnames : a.value };
  }

  if (routing.state === 'ok') messages.push('Le domaine pointe bien vers Winorder.');
  else if (routing.state === 'missing') {
    messages.push(
      apex
        ? `Aucune adresse n'est associée au domaine. Ajoutez un enregistrement A vers ${target.apexIps.join(' ou ')}.`
        : `Le sous-domaine ne pointe vers rien. Ajoutez un enregistrement CNAME vers ${target.cnameTargets[0]}.`,
    );
  } else if (routing.state === 'wrong') {
    messages.push(
      apex
        ? `Le domaine pointe vers ${routing.found.join(', ')} au lieu de ${target.apexIps.join(' ou ')}. Modifiez l'enregistrement A.`
        : `Le sous-domaine pointe vers ${routing.found.join(', ')} au lieu de ${target.cnameTargets[0]}. Modifiez l'enregistrement CNAME.`,
    );
  } else messages.push('Impossible de lire le DNS pour le moment. Réessayez dans quelques minutes.');

  const ok = txtState === 'ok' && routing.state === 'ok';
  if (!ok && (txtState === 'missing' || routing.state === 'missing' || txtState === 'mismatch' || routing.state === 'wrong')) {
    messages.push('Après une modification, le changement peut mettre de quelques minutes à quelques heures à se propager.');
  }

  return {
    ok,
    txt: { state: txtState, host, expected, found },
    routing,
    messages,
    detail: `TXT ${txtState} · routage ${routing.state}${routing.found.length ? ` (${routing.found.join(', ').slice(0, 200)})` : ''}`,
  };
}
