'use server';

import { z } from 'zod';
import { ENGAGEMENT_ICONS } from '@/lib/data/content';
import { randomUUID } from 'node:crypto';
import { validateDesign, type DesignInput } from '@/lib/design/validate';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Json } from '@/lib/supabase/database.types';
import { fail, guard, invalidateSite, isOwnImage, type ActionResult } from './shared';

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

/**
 * Apparence (gabarit + kit de marque), réservée au gérant. Tout est revalidé ici : gabarit dans la liste blanche,
 * couple de polices testé, couleurs en #RRGGBB avec palette lisible (contraste AA), médias du stockage du snack uniquement.
 * Le texte des boutons est recalculé : il est toujours lisible.
 */
export async function saveDesign(slug: string, input: DesignInput): Promise<ActionResult<{ warnings: string[] }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const tenantId = g.access.tenant.id;
  const result = validateDesign(input, (u) => isOwnImage(u, tenantId) || isOwnVideo(u, tenantId));
  if (!result.ok) return fail(result.error);
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from('tenants')
    .update({ theme: result.theme as unknown as NonNullable<Json>, theme_template: result.template })
    .eq('id', tenantId);
  if (error) return fail('Enregistrement impossible.');
  invalidateSite(slug);
  return { ok: true, warnings: result.warnings };
}

function isOwnVideo(url: string | null, tenantId: string): boolean {
  if (!url) return true;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return false;
  return url.startsWith(`${base.replace(/\/$/, '')}/storage/v1/object/public/tenant-assets/${tenantId}/`) && !url.includes('..') && /\.(mp4|webm)$/.test(url);
}

const MAX_VIDEO_BYTES = 8 * 1024 * 1024;
const VIDEO_TYPES: Record<string, 'mp4' | 'webm'> = { 'video/mp4': 'mp4', 'video/webm': 'webm' };

/**
 * Vidéo de couverture : courte boucle muette (MP4 ou WebM, 8 Mo maximum).
 * L'hébergeur refuse les envois de plus de 4,5 Mo : le navigateur envoie donc le fichier directement au stockage,
 * avec une autorisation à usage unique, puis on vérifie ce qui est réellement arrivé.
 */
export async function prepareCoverVideo(slug: string, type: string, size: number): Promise<ActionResult<{ path: string; token: string }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const ext = VIDEO_TYPES[type];
  if (!ext) return fail('Ce fichier n’est pas une vraie vidéo MP4 ou WebM.');
  if (!(size > 0) || size > MAX_VIDEO_BYTES) return fail('Vidéo trop lourde (8 Mo maximum) : une boucle de 5 à 10 secondes suffit.');
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.storage.from('tenant-assets').createSignedUploadUrl(`${g.access.tenant.id}/${randomUUID()}.${ext}`);
  if (error) return fail('Envoi impossible.');
  return { ok: true, path: data.path, token: data.token };
}

/** Le fichier reçu est relu (premiers octets, taille) : s'il n'est pas une vraie vidéo, il est supprimé. */
export async function confirmCoverVideo(slug: string, path: string): Promise<ActionResult<{ url: string }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const [folder, name, ...rest] = path.split('/');
  if (folder !== g.access.tenant.id || rest.length > 0 || !/^[0-9a-f-]{36}\.(mp4|webm)$/.test(name ?? '')) return fail('Aucun fichier reçu.');
  const bucket = createSupabaseAdminClient().storage.from('tenant-assets');
  const { data: file, error } = await bucket.download(path);
  if (error) return fail('Envoi impossible.');
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isMp4 = head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70; // « ftyp »
  const isWebm = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  if (file.size > MAX_VIDEO_BYTES || !(path.endsWith('.mp4') ? isMp4 : isWebm)) {
    await bucket.remove([path]);
    return fail('Ce fichier n’est pas une vraie vidéo MP4 ou WebM.');
  }
  return { ok: true, url: bucket.getPublicUrl(path).data.publicUrl };
}

export async function saveIdentity(slug: string, name: string): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = z.string().trim().min(1).max(80).safeParse(name);
  if (!parsed.success) return fail('Le nom du restaurant est obligatoire.');
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('tenants').update({ name: parsed.data }).eq('id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  invalidateSite(slug);
  return { ok: true };
}
