'use server';

import { headers } from 'next/headers';
import { z } from 'zod';
import { findPromo } from '@/lib/data/promo';
import { judgePromo, normalizeCode, type PromoRule } from '@/lib/promo';
import { todayIn } from '@/lib/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export type PromoCheck =
  | { ok: true; code: string; rule: PromoRule }
  | { ok: false; reason: 'invalid' | 'min_order' | 'too_many'; minOrderCents?: number };

// Freine les essais au hasard : 8 codes faux par appareil et par 10 minutes (mémoire du serveur : un frein, pas une garantie).
const attempts = new Map<string, { n: number; since: number }>();
const WINDOW = 10 * 60_000;
const MAX_FAILS = 8;

const schema = z.object({ slug: z.string().min(2).max(60), code: z.string().max(40), subtotalCents: z.number().int().min(0).max(10_000_000) });

/**
 * Le client tape un code : on lui dit s'il est valable et on lui renvoie la règle pour AFFICHER la remise.
 * La remise réellement appliquée est recalculée par le serveur à la commande.
 */
export async function checkPromoCode(input: unknown): Promise<PromoCheck> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: 'invalid' };
  const h = await headers();
  const key = `${parsed.data.slug}:${(h.get('x-forwarded-for') ?? 'local').split(',')[0]!.trim()}`;
  const now = Date.now();
  const rec = attempts.get(key);
  if (rec && now - rec.since > WINDOW) attempts.delete(key);
  if ((attempts.get(key)?.n ?? 0) >= MAX_FAILS) return { ok: false, reason: 'too_many' };
  const fail = () => {
    const cur = attempts.get(key);
    attempts.set(key, { n: (cur?.n ?? 0) + 1, since: cur?.since ?? now });
    return { ok: false, reason: 'invalid' } as const;
  };

  const admin = createSupabaseAdminClient();
  const { data: tenant } = await admin.from('tenants').select('id, timezone, status').eq('slug', parsed.data.slug).maybeSingle();
  if (!tenant || tenant.status !== 'live') return fail();
  const promo = await findPromo(admin, tenant.id, normalizeCode(parsed.data.code));
  if (!promo) return fail();
  const verdict = judgePromo(promo, parsed.data.subtotalCents, todayIn(tenant.timezone));
  if (!verdict.ok) {
    if (verdict.reason === 'min_order') return { ok: false, reason: 'min_order', minOrderCents: promo.minOrderCents };
    return fail();
  }
  return { ok: true, code: promo.code, rule: { kind: promo.kind, value: promo.value, minOrderCents: promo.minOrderCents } };
}
