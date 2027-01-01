'use server';

import { updateTag } from 'next/cache';
import { z } from 'zod';
import { assertOperator } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { registerApplePayDomain, snackStripeAccount } from '@/lib/domains/applepay';
import { hostingAdd, hostingRemove } from '@/lib/domains/hosting';
import { invalidateHostCache } from '@/lib/domains/lookup';
import { verifyDomainRow } from '@/lib/domains/verify';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const idSchema = z.string().uuid();

async function operator() {
  try {
    return await assertOperator();
  } catch {
    return null;
  }
}

async function load(id: string) {
  if (!idSchema.safeParse(id).success) return null;
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin.from('tenant_domains').select('*').eq('id', id).maybeSingle();
  if (!row) return null;
  const { data: tenant } = await admin.from('tenants').select('id, slug').eq('id', row.tenant_id).maybeSingle();
  return tenant ? { row, tenant } : null;
}

const done = (slug: string, domain: string) => {
  invalidateHostCache(domain);
  updateTag(`tenant:${slug}`);
};

/** Relit le DNS d'un domaine à la place du gérant (support). Même vérification, même résultat. */
export async function consoleRecheckDomain(id: string): Promise<Result<{ verified: boolean; message: string }>> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const found = await load(id);
  if (!found) return fail('Domaine introuvable.');
  if (found.row.kind !== 'custom') return fail('Cette adresse automatique ne se vérifie pas.');
  try {
    const outcome = await verifyDomainRow(found.row);
    if (outcome.throttled) return fail(`Patientez ${outcome.retryInSeconds} seconde(s) avant de relancer.`);
    await audit({ actorId: op.id, actorEmail: op.email, tenantId: found.tenant.id, tenantSlug: found.tenant.slug, action: 'domain.rechecked', details: { domain: found.row.domain, verified: outcome.verified } });
    done(found.tenant.slug, found.row.domain);
    return { ok: true, verified: outcome.verified, message: outcome.report.messages[0] ?? '' };
  } catch (e) {
    console.error('consoleRecheckDomain', e instanceof Error ? e.message : e);
    return fail('La vérification n’a pas pu aboutir.');
  }
}

/** Mode manuel : l'opérateur a ajouté (ou retiré) le domaine dans le tableau de bord de l'hébergeur et le note ici. */
export async function consoleSetHostingState(id: string, state: 'ok' | 'pending' | 'manual'): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!['ok', 'pending', 'manual'].includes(state)) return fail('État invalide.');
  const found = await load(id);
  if (!found) return fail('Domaine introuvable.');
  if (found.row.kind !== 'custom') return fail('Cette adresse automatique n’a rien à ajouter.');
  const { error } = await createSupabaseAdminClient().from('tenant_domains').update({ hosting_state: state, hosting_error: null }).eq('id', id);
  if (error) return fail('Enregistrement impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: found.tenant.id, tenantSlug: found.tenant.slug, action: 'domain.hosting_marked', details: { domain: found.row.domain, state } });
  done(found.tenant.slug, found.row.domain);
  return { ok: true };
}

/** Ajoute le domaine à l'hébergeur par l'API (si les clés sont configurées), sinon explique qu'il faut le faire à la main. */
export async function consoleAddToHosting(id: string): Promise<Result<{ message: string; state: string }>> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const found = await load(id);
  if (!found) return fail('Domaine introuvable.');
  if (found.row.kind !== 'custom') return fail('Cette adresse automatique n’a rien à ajouter.');
  if (found.row.status !== 'verified') return fail('Le domaine doit d’abord être vérifié (preuve DNS) avant d’être ajouté à l’hébergeur.');
  const result = await hostingAdd(found.row.domain);
  await createSupabaseAdminClient().from('tenant_domains').update({ hosting_state: result.state, hosting_error: result.state === 'error' ? result.message.slice(0, 480) : null }).eq('id', id);
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: found.tenant.id, tenantSlug: found.tenant.slug, action: 'domain.hosting_added', details: { domain: found.row.domain, state: result.state } });
  done(found.tenant.slug, found.row.domain);
  return { ok: true, message: result.message, state: result.state };
}

/** Enregistre le domaine pour Apple Pay chez Stripe (API) ou, en mode manuel, le marque comme fait à la main. */
export async function consoleApplePay(id: string, manualDone = false): Promise<Result<{ message: string; state: string }>> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const found = await load(id);
  if (!found) return fail('Domaine introuvable.');
  if (found.row.status !== 'verified') return fail('Le domaine doit d’abord être vérifié.');
  const admin = createSupabaseAdminClient();
  let state: 'manual' | 'registered' | 'error';
  let message: string;
  if (manualDone) {
    state = 'registered';
    message = 'Marqué comme enregistré dans le tableau de bord Stripe.';
  } else {
    const result = await registerApplePayDomain(found.row.domain, await snackStripeAccount(found.tenant.id));
    state = result.state;
    message = result.message;
  }
  await admin.from('tenant_domains').update({ apple_pay_state: state, apple_pay_error: state === 'error' ? message.slice(0, 480) : null }).eq('id', id);
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: found.tenant.id, tenantSlug: found.tenant.slug, action: 'domain.apple_pay', details: { domain: found.row.domain, state } });
  done(found.tenant.slug, found.row.domain);
  return { ok: true, message, state };
}

/** Supprime un domaine (support : domaine abusif, demande du gérant). */
export async function consoleDeleteDomain(id: string): Promise<Result> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const found = await load(id);
  if (!found) return fail('Domaine introuvable.');
  if (found.row.kind !== 'custom') return fail('L’adresse automatique d’un restaurant ne se supprime pas.');
  await hostingRemove(found.row.domain);
  const { error } = await createSupabaseAdminClient().from('tenant_domains').delete().eq('id', id);
  if (error) return fail('Suppression impossible.');
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: found.tenant.id, tenantSlug: found.tenant.slug, action: 'domain.deleted_by_operator', details: { domain: found.row.domain } });
  done(found.tenant.slug, found.row.domain);
  return { ok: true };
}
