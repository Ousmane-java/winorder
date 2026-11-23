'use server';

import { z } from 'zod';
import { auditAccess } from '@/lib/audit';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Json } from '@/lib/supabase/database.types';
import { fail, guard, invalidateSite, type ActionResult } from './shared';

const loc = (max: number) => z.object({ fr: z.string().trim().max(max), en: z.string().trim().max(max).optional() });

const schema = z.object({
  notice: z.object({ text: loc(140), until: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]) }),
  cartMessage: loc(140),
});

export type AnnouncementsInput = z.infer<typeof schema>;

const strip = (v: { fr: string; en?: string | undefined }) => ({ fr: v.fr, ...(v.en ? { en: v.en } : {}) });

/**
 * Annonces du gérant : bandeau en haut du site et message dans le panier.
 * Ne touche qu'à ces deux clés du contenu : les textes du site (accroche, engagements) ne sont jamais écrasés.
 */
export async function saveAnnouncements(slug: string, input: AnnouncementsInput): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail('Message ou date invalide.');
  const v = parsed.data;
  const admin = createSupabaseAdminClient();
  // on relit le contenu juste avant d'écrire : une modification faite ailleurs entre-temps n'est pas perdue
  const { data: row } = await admin.from('tenants').select('content').eq('id', g.access.tenant.id).single();
  const current = (row?.content && typeof row.content === 'object' && !Array.isArray(row.content) ? row.content : {}) as Record<string, unknown>;
  const next: Record<string, unknown> = { ...current };
  if (v.notice.text.fr) next.notice = { text: strip(v.notice.text), until: v.notice.until || null };
  else delete next.notice;
  if (v.cartMessage.fr) next.cartMessage = strip(v.cartMessage);
  else delete next.cartMessage;
  const { error } = await admin.from('tenants').update({ content: next as unknown as NonNullable<Json> }).eq('id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  await auditAccess(g.access, 'settings.announcements', { notice: Boolean(v.notice.text.fr), cartMessage: Boolean(v.cartMessage.fr) });
  invalidateSite(slug);
  return { ok: true };
}
