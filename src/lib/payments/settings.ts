import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

export type PaymentSettings = { accountId: string; feeBps: number; feeFixedCents: number };

/**
 * Compte Stripe et commission d'un snack. Changer la commission ne touche pas au paiement en ligne ; seul un autre compte Stripe
 * le coupe, le temps de le vérifier auprès de Stripe.
 */
export async function savePaymentSettings(
  admin: SupabaseClient<Database>,
  tenantId: string,
  input: PaymentSettings,
): Promise<{ ok: true; accountChanged: boolean } | { ok: false; error: string }> {
  const current = await admin.from('tenant_payments').select('stripe_account_id').eq('tenant_id', tenantId).maybeSingle();
  if (current.error) return { ok: false, error: 'Enregistrement impossible.' };
  const accountChanged = (current.data?.stripe_account_id ?? '') !== input.accountId;

  const { error } = await admin.from('tenant_payments').upsert(
    {
      tenant_id: tenantId,
      platform_fee_bps: input.feeBps,
      platform_fee_fixed_cents: input.feeFixedCents,
      ...(accountChanged ? { stripe_account_id: input.accountId || null, charges_enabled: false } : {}),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'tenant_id' },
  );
  if (error) return { ok: false, error: error.code === '23505' ? 'Ce compte Stripe est déjà utilisé par un autre restaurant.' : 'Enregistrement impossible.' };
  if (accountChanged) await admin.from('tenants').update({ pay_online_enabled: false }).eq('id', tenantId);
  return { ok: true, accountChanged };
}
