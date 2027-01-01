'use server';

import { z } from 'zod';
import { auditAccess } from '@/lib/audit';
import { isValidCode, normalizeCode } from '@/lib/promo';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { fail, guard, type ActionResult } from './shared';

const ymd = z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]);

const createSchema = z
  .object({
    code: z.string().max(40),
    kind: z.enum(['percent', 'amount']),
    value: z.number().int().min(1),
    minOrderCents: z.number().int().min(0).max(100_000),
    startsOn: ymd,
    endsOn: ymd,
    maxUses: z.number().int().min(1).max(100_000).nullable(),
  })
  .refine((v) => v.kind !== 'percent' || v.value <= 100, { message: 'Un pourcentage va de 1 à 100.' })
  .refine((v) => v.kind !== 'amount' || v.value <= 100_000, { message: 'Montant trop élevé.' })
  .refine((v) => !v.startsOn || !v.endsOn || v.endsOn >= v.startsOn, { message: 'La date de fin doit être après la date de début.' });

export type PromoInput = z.infer<typeof createSchema>;

const idSchema = z.string().uuid();
const MAX_CODES = 100;

/** Codes promo de SON snack : le gérant les crée, les met en pause et les supprime. Les codes ne sont jamais lisibles par le public. */
export async function createPromo(slug: string, input: PromoInput): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Informations invalides.');
  const v = parsed.data;
  const code = normalizeCode(v.code);
  if (!isValidCode(code)) return fail('Le code doit faire 3 à 20 caractères : lettres et chiffres uniquement.');

  const admin = createSupabaseAdminClient();
  const { count } = await admin.from('promo_codes').select('id', { count: 'exact', head: true }).eq('tenant_id', g.access.tenant.id);
  if ((count ?? 0) >= MAX_CODES) return fail('Vous avez atteint la limite de 100 codes : supprimez les anciens.');
  const { error } = await admin.from('promo_codes').insert({
    tenant_id: g.access.tenant.id,
    code,
    kind: v.kind,
    value: v.value,
    min_order_cents: v.minOrderCents,
    starts_on: v.startsOn || null,
    ends_on: v.endsOn || null,
    max_uses: v.maxUses,
  });
  if (error) return fail(error.code === '23505' ? 'Ce code existe déjà.' : 'Enregistrement impossible.');
  await auditAccess(g.access, 'promo.created', { code, kind: v.kind, value: v.value });
  return { ok: true };
}

export async function setPromoActive(slug: string, id: string, active: boolean): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Requête invalide.');
  const { error } = await createSupabaseAdminClient().from('promo_codes').update({ active }).eq('id', id).eq('tenant_id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  await auditAccess(g.access, active ? 'promo.enabled' : 'promo.disabled', { id });
  return { ok: true };
}

export async function deletePromo(slug: string, id: string): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Requête invalide.');
  const { error } = await createSupabaseAdminClient().from('promo_codes').delete().eq('id', id).eq('tenant_id', g.access.tenant.id);
  if (error) return fail('Suppression impossible.');
  await auditAccess(g.access, 'promo.deleted', { id });
  return { ok: true };
}
