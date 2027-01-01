import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

/**
 * Une commande annulée ou expirée rend l’utilisation du code promo : sinon un paiement abandonné
 * « consomme » un code limité sans que personne en ait profité.
 * À appeler une seule fois par commande, juste après son passage à annulée ou expirée.
 */
export async function releasePromoUse(admin: SupabaseClient<Database>, tenantId: string, code: string | null): Promise<void> {
  if (!code) return;
  // écriture conditionnelle : deux annulations en même temps ne se marchent pas dessus
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data } = await admin.from('promo_codes').select('id, uses_count').eq('tenant_id', tenantId).eq('code', code).maybeSingle();
    if (!data || data.uses_count <= 0) return;
    const { data: done } = await admin.from('promo_codes').update({ uses_count: data.uses_count - 1 }).eq('id', data.id).eq('uses_count', data.uses_count).select('id');
    if (done?.length) return;
  }
}
