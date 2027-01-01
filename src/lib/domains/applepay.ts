import 'server-only';
import { paymentsMode } from '@/lib/payments/config';
import { getStripe } from '@/lib/payments/stripe';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/**
 * Apple Pay sur le domaine d'un snack : le domaine doit être enregistré chez Stripe (API payment_method_domains), et le fichier
 * /.well-known/apple-developer-merchantid-domain-association doit être servi sur ce domaine (voir src/app/api/domains/apple-pay-association).
 * L'enregistrement se fait sur le compte Stripe du SNACK, puisque c'est lui qui encaisse.
 *
 * Activé seulement si STRIPE_APPLE_PAY_DOMAIN_REGISTRATION=1 ET que les clés Stripe sont présentes. Sinon « mode manuel » :
 * l'opérateur enregistre le domaine dans le tableau de bord Stripe (Paramètres > Moyens de paiement > Domaines).
 *
 * Ce code n'a PAS été exécuté contre l'API Stripe réelle ici (aucune clé) : il est couvert par un faux client Stripe dans les tests.
 */
export type ApplePayState = 'manual' | 'registered' | 'error';
export type ApplePayResult = { state: ApplePayState; message: string };

/** Partie de l'API Stripe utilisée (permet un faux client dans les tests). `on` = le compte du snack. */
type On = { stripeAccount: string };
export type StripeDomains = {
  paymentMethodDomains: {
    create(params: { domain_name: string }, on: On): Promise<{ id: string; domain_name?: string; apple_pay?: { status?: string }; enabled?: boolean }>;
    list(params: { domain_name: string; limit?: number }, on: On): Promise<{ data: { id: string; domain_name?: string }[] }>;
    validate(id: string, params: Record<string, never>, on: On): Promise<{ id: string; apple_pay?: { status?: string } }>;
  };
};

/** Compte Stripe du snack, ou null s'il n'en a pas encore. */
export async function snackStripeAccount(tenantId: string): Promise<string | null> {
  const { data } = await createSupabaseAdminClient().from('tenant_payments').select('stripe_account_id').eq('tenant_id', tenantId).maybeSingle();
  return data?.stripe_account_id ?? null;
}

export function applePayRegistrationEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.STRIPE_APPLE_PAY_DOMAIN_REGISTRATION === '1' && Boolean(env.STRIPE_SECRET_KEY);
}

export async function registerApplePayDomain(domain: string, account: string | null, deps: { stripe?: StripeDomains; enabled?: boolean } = {}): Promise<ApplePayResult> {
  const enabled = deps.enabled ?? (applePayRegistrationEnabled() && paymentsMode() === 'stripe');
  if (!enabled) return { state: 'manual', message: 'À enregistrer dans le tableau de bord Stripe du restaurant (mode manuel).' };
  if (!account) return { state: 'manual', message: 'Créez d’abord le compte Stripe du restaurant, puis réessayez.' };
  const on = { stripeAccount: account };
  try {
    const stripe = deps.stripe ?? (getStripe() as unknown as StripeDomains);
    let id: string;
    try {
      id = (await stripe.paymentMethodDomains.create({ domain_name: domain }, on)).id;
    } catch (e) {
      // déjà enregistré : on retrouve l'enregistrement existant
      const existing = await stripe.paymentMethodDomains.list({ domain_name: domain, limit: 1 }, on);
      const found = existing.data[0];
      if (!found) throw e;
      id = found.id;
    }
    const checked = await stripe.paymentMethodDomains.validate(id, {}, on);
    const status = checked.apple_pay?.status;
    if (status === 'active') return { state: 'registered', message: 'Apple Pay est actif sur ce domaine.' };
    return { state: 'error', message: 'Stripe n’a pas encore validé Apple Pay sur ce domaine (le site doit déjà répondre sur ce domaine). Réessayez plus tard.' };
  } catch (e) {
    console.error('registerApplePayDomain', e instanceof Error ? e.message : e);
    return { state: 'error', message: 'Stripe a refusé l’enregistrement du domaine pour Apple Pay.' };
  }
}
