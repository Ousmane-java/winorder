'use server';

import { z } from 'zod';
import { auditAccess } from '@/lib/audit';
import { todayIn } from '@/lib/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Json } from '@/lib/supabase/database.types';
import { fail, guard, invalidateSite, type ActionResult } from './shared';

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = z.string().trim().max(80);

const schema = z
  .array(
    z.object({
      from: ymd,
      to: ymd,
      reason: z.object({ fr: text, en: text.optional() }).nullable(),
    }),
  )
  .max(24);

export type ClosuresInput = z.infer<typeof schema>;

/** Fermetures exceptionnelles (congés, travaux, jour férié) : modifiables par le gérant. */
export async function saveClosures(slug: string, input: ClosuresInput): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail('Dates ou texte invalides.');
  const today = todayIn(g.access.tenant.timezone);
  const closures = parsed.data
    .filter((c) => c.to >= today) // les fermetures passées sont retirées d'elles-mêmes
    .map((c) => ({ from: c.from, to: c.to, reason: c.reason?.fr ? { fr: c.reason.fr, ...(c.reason.en ? { en: c.reason.en } : {}) } : null }));
  if (closures.some((c) => c.to < c.from)) return fail('La date de fin doit être après la date de début.');
  const sorted = [...closures].sort((a, b) => a.from.localeCompare(b.from));
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]!.from <= sorted[i - 1]!.to) return fail('Deux fermetures se chevauchent : fusionne-les.');
  }
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('tenants').update({ closures: sorted as unknown as NonNullable<Json> }).eq('id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  await auditAccess(g.access, 'settings.closures', { count: sorted.length });
  invalidateSite(slug);
  return { ok: true };
}
