'use server';

import { z } from 'zod';
import { ENGAGEMENT_ICONS } from '@/lib/data/content';
import { parseTheme, type Theme } from '@/lib/theme';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Json } from '@/lib/supabase/database.types';
import { fail, guard, invalidateSite, type ActionResult } from './shared';

const loc = (max: number, required = false) =>
  z.object({ fr: required ? z.string().trim().min(1).max(max) : z.string().trim().max(max), en: z.string().trim().max(max).optional() });

const contentSchema = z.object({
  hero: z.object({ eyebrow: loc(60), title: loc(120, true), subtitle: loc(240) }),
  engagementsTitle: loc(80),
  engagements: z
    .array(z.object({ icon: z.enum(ENGAGEMENT_ICONS), title: loc(60, true), text: loc(200) }))
    .max(6),
});

export type ContentInput = z.infer<typeof contentSchema>;

const strip = (v: { fr: string; en?: string | undefined }) => ({ fr: v.fr, ...(v.en ? { en: v.en } : {}) });

/** Textes du site (accroche, engagements) : le gérant les modifie lui-même. */
export async function saveContent(slug: string, input: ContentInput): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = contentSchema.safeParse(input);
  if (!parsed.success) return fail('Le titre du site et chaque engagement doivent avoir un titre.');
  const v = parsed.data;
  const content = {
    hero: { eyebrow: strip(v.hero.eyebrow), title: strip(v.hero.title), subtitle: strip(v.hero.subtitle) },
    engagementsTitle: strip(v.engagementsTitle),
    engagements: v.engagements.map((e) => ({ icon: e.icon, title: strip(e.title), text: strip(e.text) })),
  };
  const admin = createSupabaseAdminClient();
  // les annonces (bandeau, message du panier) se gèrent ailleurs : on ne les écrase jamais ici
  const current = (g.access.tenant.content && typeof g.access.tenant.content === 'object' && !Array.isArray(g.access.tenant.content) ? g.access.tenant.content : {}) as Record<string, unknown>;
  const merged = { ...current, ...content };
  const { error } = await admin.from('tenants').update({ content: merged as unknown as NonNullable<Json> }).eq('id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  invalidateSite(slug);
  return { ok: true };
}

/** Apparence (modifiable par le gérant) : tout est validé (couleurs #RRGGBB, polices dans une liste fermée, nombres bornés). */
export async function saveTheme(slug: string, input: Theme): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const theme = parseTheme(input);
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('tenants').update({ theme: theme as unknown as NonNullable<Json> }).eq('id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  invalidateSite(slug);
  return { ok: true };
}

export async function saveIdentity(slug: string, name: string): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = z.string().trim().min(1).max(80).safeParse(name);
  if (!parsed.success) return fail('Le nom du snack est obligatoire.');
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('tenants').update({ name: parsed.data }).eq('id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  invalidateSite(slug);
  return { ok: true };
}
