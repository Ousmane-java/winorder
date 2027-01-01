import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { registerApplePayDomain, snackStripeAccount, type ApplePayResult } from './applepay';
import { getDomainConfig } from './config';
import { checkDomainDns, createNodeResolver, type DnsReport, type DnsResolver } from './dns';
import { hostingAdd, type HostingResult } from './hosting';
import { invalidateHostCache } from './lookup';
import type { DomainRow } from './store';

/** Délai minimum entre deux vérifications d'un même domaine (évite d'interroger le DNS en boucle). */
export const CHECK_THROTTLE_MS = 8000;

export type VerifyOutcome =
  | { throttled: true; retryInSeconds: number }
  | { throttled: false; verified: boolean; status: 'pending' | 'verified' | 'error'; report: DnsReport; hosting: HostingResult | null; applePay: ApplePayResult | null };

export type VerifyDeps = {
  resolver?: DnsResolver;
  now?: () => Date;
  addToHosting?: (domain: string) => Promise<HostingResult>;
  registerApplePay?: (domain: string) => Promise<ApplePayResult>;
};

const clip = (s: string | null | undefined, n = 480) => (s ? s.slice(0, n) : null);

/**
 * Vérifie un domaine personnalisé et met la base à jour. Ne contrôle PAS les droits : l'appelant (action du gérant ou de
 * l'opérateur) l'a déjà fait. Le domaine n'est « vérifié » (donc servi par l'application) que si les DEUX preuves DNS sont là.
 */
export async function verifyDomainRow(row: DomainRow, deps: VerifyDeps = {}): Promise<VerifyOutcome> {
  const now = (deps.now ?? (() => new Date()))();
  if (row.kind !== 'custom') throw new Error('seuls les domaines personnalisés se vérifient');
  if (row.last_checked_at) {
    const elapsed = now.getTime() - new Date(row.last_checked_at).getTime();
    if (elapsed < CHECK_THROTTLE_MS) return { throttled: true, retryInSeconds: Math.ceil((CHECK_THROTTLE_MS - elapsed) / 1000) };
  }

  const cfg = getDomainConfig();
  const admin = createSupabaseAdminClient();
  const report = await checkDomainDns(row.domain, row.verification_token, { cnameTargets: cfg.cnameTargets, apexIps: cfg.apexIps }, deps.resolver ?? (await createNodeResolver()));

  // historique (on garde les 30 dernières vérifications)
  await admin.from('domain_checks').insert({
    domain_id: row.id,
    tenant_id: row.tenant_id,
    ok: report.ok,
    txt_state: report.txt.state,
    routing_state: report.routing.state,
    detail: clip(report.detail, 580),
  });
  const { data: old } = await admin.from('domain_checks').select('id').eq('domain_id', row.id).order('at', { ascending: false }).range(30, 200);
  if (old?.length) await admin.from('domain_checks').delete().in('id', old.map((o) => o.id));

  const checkedAt = now.toISOString();

  if (report.ok) {
    const hosting = await (deps.addToHosting ?? ((d) => hostingAdd(d)))(row.domain);
    // Apple Pay : seulement quand l'hébergeur répond déjà sur ce domaine (Stripe va lire le fichier de vérification sur le domaine)
    const applePay = hosting.state === 'ok' ? await (deps.registerApplePay ?? (async (d) => registerApplePayDomain(d, await snackStripeAccount(row.tenant_id))))(row.domain) : null;
    const { error } = await admin
      .from('tenant_domains')
      .update({
        status: 'verified',
        verified_at: row.verified_at ?? checkedAt,
        last_checked_at: checkedAt,
        last_error: null,
        hosting_state: hosting.state,
        hosting_error: hosting.state === 'error' ? clip(hosting.message) : null,
        ...(applePay ? { apple_pay_state: applePay.state, apple_pay_error: applePay.state === 'error' ? clip(applePay.message) : null } : {}),
      })
      .eq('id', row.id);
    if (error) {
      // un autre snack a déjà prouvé le contrôle de ce domaine (index d'unicité des domaines vérifiés)
      const taken = error.code === '23505';
      await admin
        .from('tenant_domains')
        .update({ status: 'error', last_checked_at: checkedAt, last_error: taken ? 'Ce domaine a déjà été vérifié par un autre restaurant.' : 'Enregistrement impossible.' })
        .eq('id', row.id);
      invalidateHostCache(row.domain);
      return { throttled: false, verified: false, status: 'error', report: { ...report, ok: false, messages: [taken ? 'Ce domaine est déjà utilisé par un autre restaurant.' : 'Enregistrement impossible, réessayez.'] }, hosting, applePay };
    }
    // premier domaine vérifié du snack : il devient le principal
    const { data: primary } = await admin.from('tenant_domains').select('id').eq('tenant_id', row.tenant_id).eq('kind', 'custom').eq('is_primary', true).maybeSingle();
    if (!primary) await admin.from('tenant_domains').update({ is_primary: true }).eq('id', row.id);
    invalidateHostCache(row.domain);
    return { throttled: false, verified: true, status: 'verified', report, hosting, applePay };
  }

  // Échec : « en attente » tant que rien n'est configuré ; « erreur » si quelque chose existe mais est faux, ou si un domaine
  // vérifié ne répond plus. Une panne du service de noms (état « error ») ne change jamais le statut : ce n'est pas la faute du gérant.
  const lookupFailed = report.txt.state === 'error' || report.routing.state === 'error';
  const definitive = !lookupFailed;
  const nothingYet = report.txt.state === 'missing' && report.routing.state === 'missing';
  const status: 'pending' | 'verified' | 'error' = !definitive ? (row.status as 'pending' | 'verified' | 'error') : nothingYet && row.status !== 'verified' ? 'pending' : 'error';
  await admin
    .from('tenant_domains')
    .update({ status, last_checked_at: checkedAt, last_error: clip(report.messages.filter((m) => !m.startsWith('Après une modification')).join(' ')) })
    .eq('id', row.id);
  invalidateHostCache(row.domain);
  return { throttled: false, verified: false, status, report, hosting: null, applePay: null };
}
