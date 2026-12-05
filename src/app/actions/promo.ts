'use server';

import { headers } from 'next/headers';
import { z } from 'zod';
import { findPromo } from '@/lib/data/promo';
import { judgePromo, normalizeCode, type PromoRule } from '@/lib/promo';
import { RULES, clientIp, rateLimitPeek, rateLimitTake } from '@/lib/rate-limit';
import { todayIn } from '@/lib/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export type PromoCheck =
  | { ok: true; code: string; rule: PromoRule }
  | { ok: false; reason: 'invalid' | 'min_order' | 'too_many'; minOrderCents?: number };

const schema = z.object({ slug: z.string().min(2).max(60), code: z.string().max(40), subtotalCents: z.number().int().min(0).max(10_000_000) });

/**
 * Le client tape un code : on lui dit s'il est valable et on lui renvoie la règle pour AFFICHER la remise.
 * La remise réellement appliquée est recalculée par le serveur à la commande.
 */
export async function checkPromoCode(input: unknown): Promise<PromoCheck> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: 'invalid' };
  const h = await headers();
  // Frein partagé entre serveurs (compteurs en base) : 8 codes faux par adresse, snack et 10 minutes.
  // On ne compte que les ÉCHECS : un client qui tape le bon code du premier coup n'est jamais freiné.
  const who = [parsed.data.slug, clientIp(h)];
  if (!(await rateLimitPeek(RULES.promoFails, who)).ok) return { ok: false, reason: 'too_many' };
  const fail = async () => {
    await rateLimitTake(RULES.promoFails, who);
    return { ok: false, reason: 'invalid' } as const;
  };

  const admin = createSupabaseAdminClient();
  const { data: tenant } = await admin.from('tenants').select('id, timezone, status').eq('slug', parsed.data.slug).maybeSingle();
  if (!tenant || tenant.status !== 'live') return await fail();
  const promo = await findPromo(admin, tenant.id, normalizeCode(parsed.data.code));
  if (!promo) return await fail();
  const verdict = judgePromo(promo, parsed.data.subtotalCents, todayIn(tenant.timezone));
  if (!verdict.ok) {
    if (verdict.reason === 'min_order') return { ok: false, reason: 'min_order', minOrderCents: promo.minOrderCents };
    return await fail();
  }
  return { ok: true, code: promo.code, rule: { kind: promo.kind, value: promo.value, minOrderCents: promo.minOrderCents } };
}
