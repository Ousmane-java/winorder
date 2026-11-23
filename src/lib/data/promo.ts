import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { isValidCode, normalizeCode, type PromoRow } from '@/lib/promo';

export type StoredPromo = PromoRow & { id: string; code: string };

/** Charge un code d'UN snack (jamais d'un autre) ; null s'il n'existe pas. */
export async function findPromo(admin: SupabaseClient<Database>, tenantId: string, rawCode: string): Promise<StoredPromo | null> {
  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) return null;
  const { data } = await admin.from('promo_codes').select('*').eq('tenant_id', tenantId).eq('code', code).maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    code: data.code,
    kind: data.kind as StoredPromo['kind'],
    value: data.value,
    minOrderCents: data.min_order_cents,
    active: data.active,
    startsOn: data.starts_on,
    endsOn: data.ends_on,
    maxUses: data.max_uses,
    usesCount: data.uses_count,
  };
}
