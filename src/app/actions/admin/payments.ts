'use server';

import { z } from 'zod';
import { auditAccess } from '@/lib/audit';
import { registerApplePayDomain } from '@/lib/domains/applepay';
import { paymentsMode } from '@/lib/payments/config';
import { savePaymentSettings } from '@/lib/payments/settings';
import { canSell, getStripe, newAccountParams, paysItsOwnFees } from '@/lib/payments/stripe';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { fail, guard, invalidateSite, type ActionResult } from './shared';

const accountSchema = z.object({
  accountId: z.union([z.literal(''), z.string().regex(/^acct_[A-Za-z0-9]{8,40}$/)]),
  feePercent: z.number().min(0).max(30),
  feeFixed: z.number().min(0).max(5),
});

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3210').replace(/\/$/, '');

/** Compte Stripe du snack et commission de la plateforme : réservé à l'opérateur. */
export async function saveStripeAccount(slug: string, input: { accountId: string; feePercent: number; feeFixed: number }): Promise<ActionResult<{ accountChanged: boolean }>> {
  const g = await guard(slug, 'operator');
  if ('error' in g) return g.error;
  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) return fail('Identifiant Stripe invalide (il commence par « acct_ ») ou commission hors limites (0 à 30 %, 0 à 5 € par commande).');
  const fees = { feeBps: Math.round(parsed.data.feePercent * 100), feeFixedCents: Math.round(parsed.data.feeFixed * 100) };
  const saved = await savePaymentSettings(createSupabaseAdminClient(), g.access.tenant.id, { accountId: parsed.data.accountId, ...fees });
  if (!saved.ok) return fail(saved.error);
  await auditAccess(g.access, 'payments.account_saved', {
    account: parsed.data.accountId ? `…${parsed.data.accountId.slice(-4)}` : null,
    accountChanged: saved.accountChanged,
    feePercent: parsed.data.feePercent,
    feeFixedCents: fees.feeFixedCents,
  });
  invalidateSite(slug);
  return { ok: true, accountChanged: saved.accountChanged };
}

/** Crée le compte Stripe du snack (s'il n'existe pas) et renvoie le lien où le gérant remplit ses informations bancaires. */
export async function createStripeOnboarding(slug: string): Promise<ActionResult<{ url: string }>> {
  const g = await guard(slug, 'operator');
  if ('error' in g) return g.error;
  if (paymentsMode() !== 'stripe') return fail('Stripe n’est pas configuré sur ce serveur (clés manquantes).');
  const admin = createSupabaseAdminClient();
  const tenant = g.access.tenant;
  try {
    const stripe = getStripe();
    const { data: existing } = await admin.from('tenant_payments').select('stripe_account_id').eq('tenant_id', tenant.id).maybeSingle();
    let accountId = existing?.stripe_account_id ?? null;
    if (!accountId) {
      const account = await stripe.accounts.create(newAccountParams(tenant));
      accountId = account.id;
      const { error } = await admin
        .from('tenant_payments')
        .upsert({ tenant_id: tenant.id, stripe_account_id: accountId, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id' });
      if (error) return fail('Enregistrement impossible.');
    }
    const link = await stripe.accountLinks.create({
      account: accountId,
      type: 'account_onboarding',
      refresh_url: `${siteUrl()}/admin/${slug}/settings`,
      return_url: `${siteUrl()}/admin/${slug}/settings`,
    });
    await auditAccess(g.access, 'payments.onboarding_started');
    return { ok: true, url: link.url };
  } catch (e) {
    console.error('createStripeOnboarding', e instanceof Error ? e.message : e);
    return fail('Stripe a refusé la demande. Vérifiez les clés et réessayez.');
  }
}

/**
 * Le snack est le vendeur : Apple Pay doit être activé sur SON compte, pour chaque adresse où ses clients paient
 * (l'adresse de Winorder et ses domaines vérifiés). Sans effet en mode manuel ; un échec ne bloque rien.
 */
async function enableApplePay(tenantId: string, account: string) {
  const { data } = await createSupabaseAdminClient().from('tenant_domains').select('domain').eq('tenant_id', tenantId).eq('status', 'verified');
  const domains = new Set([new URL(siteUrl()).hostname, ...(data ?? []).map((d) => d.domain)]);
  domains.delete('localhost');
  for (const domain of domains) await registerApplePayDomain(domain, account);
}

/** Relit l'état du compte chez Stripe (le snack peut-il encaisser ?). */
export async function refreshStripeStatus(slug: string): Promise<ActionResult<{ chargesEnabled: boolean }>> {
  const g = await guard(slug, 'operator');
  if ('error' in g) return g.error;
  if (paymentsMode() !== 'stripe') return fail('Stripe n’est pas configuré sur ce serveur (clés manquantes).');
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin.from('tenant_payments').select('stripe_account_id').eq('tenant_id', g.access.tenant.id).maybeSingle();
  if (!row?.stripe_account_id) return fail('Aucun compte Stripe n’est encore associé à ce restaurant.');
  try {
    const account = await getStripe().accounts.retrieve(row.stripe_account_id);
    const enabled = canSell(account);
    await admin.from('tenant_payments').update({ charges_enabled: enabled, updated_at: new Date().toISOString() }).eq('tenant_id', g.access.tenant.id);
    if (!enabled) await admin.from('tenants').update({ pay_online_enabled: false }).eq('id', g.access.tenant.id);
    invalidateSite(slug);
    if (!paysItsOwnFees(account)) return fail('Ce compte Stripe est d’un ancien type : les frais seraient payés par Winorder. Videz l’identifiant, enregistrez, puis créez un nouveau compte.');
    if (enabled) await enableApplePay(g.access.tenant.id, row.stripe_account_id);
    return { ok: true, chargesEnabled: enabled };
  } catch (e) {
    console.error('refreshStripeStatus', e instanceof Error ? e.message : e);
    return fail('Impossible de joindre Stripe pour le moment.');
  }
}
