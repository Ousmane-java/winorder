import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** Le compte Stripe de ce snack peut-il encaisser ? Seul ce oui/non sort de la table des paiements. */
export async function isStripeReady(tenantId: string): Promise<boolean> {
  const { data } = await createSupabaseAdminClient().from('tenant_payments').select('stripe_account_id, charges_enabled').eq('tenant_id', tenantId).maybeSingle();
  return Boolean(data?.stripe_account_id && data.charges_enabled);
}
