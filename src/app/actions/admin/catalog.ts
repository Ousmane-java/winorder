'use server';

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/database.types';
import { slugify } from '@/lib/utils';
import { auditAccess } from '@/lib/audit';
import { fail, guard, invalidateSite, isOwnImage, type ActionResult } from './shared';

const idSchema = z.string().uuid();
const text = (max: number) => z.string().trim().max(max);
const localized = z.object({ fr: text(80).min(1), en: text(80).optional() });
const optionalLocalized = z.object({ fr: text(300), en: text(300).optional() });
/** Origine d'une viande (ex. « Bœuf : France ») : texte court, FR/EN, facultatif. Absent = on ne change rien. */
const originField = z.object({ fr: text(100), en: text(100).optional() }).optional();
const originValue = (o: { fr: string; en?: string | undefined } | undefined) => (o && (o.fr || o.en) ? clean(o) : {});

const clean = (v: { fr: string; en?: string | undefined }) => ({ fr: v.fr, ...(v.en ? { en: v.en } : {}) });

/* ------------------------------------------------------------------ catégories */

const imageField = z.string().max(500).nullable();

const categorySchema = z.object({
  id: idSchema.optional(),
  name: localized,
  imageUrl: imageField,
  upsellMode: z.enum(['none', 'always', 'alone_only', 'with_main']),
  isActive: z.boolean(),
});

export async function saveCategory(slug: string, input: z.infer<typeof categorySchema>): Promise<ActionResult<{ id: string }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return fail('Le nom de la catégorie est obligatoire.');
  const v = parsed.data;
  const admin = createSupabaseAdminClient();
  const tenantId = g.access.tenant.id;
  if (!isOwnImage(v.imageUrl, tenantId)) return fail('Image non valide : envoyez-la depuis l’admin.');

  if (v.id) {
    const { error } = await admin
      .from('categories')
      .update({ name: clean(v.name), upsell_mode: v.upsellMode, is_active: v.isActive, image_url: v.imageUrl })
      .eq('id', v.id)
      .eq('tenant_id', tenantId);
    if (error) return fail('Enregistrement impossible.');
    invalidateSite(slug);
    return { ok: true, id: v.id };
  }
  const { data: last } = await admin.from('categories').select('sort_order').eq('tenant_id', tenantId).order('sort_order', { ascending: false }).limit(1);
  const { data, error } = await admin
    .from('categories')
    .insert({ tenant_id: tenantId, name: clean(v.name), image_url: v.imageUrl, upsell_mode: v.upsellMode, is_active: v.isActive, sort_order: (last?.[0]?.sort_order ?? -1) + 1 })
    .select('id')
    .single();
  if (error || !data) return fail('Création impossible.');
  invalidateSite(slug);
  return { ok: true, id: data.id };
}

/** Le gérant peut masquer/afficher une catégorie entière (ex. fin de saison). */
export async function toggleCategory(slug: string, id: string, active: boolean): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Catégorie invalide.');
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('categories').update({ is_active: active }).eq('id', id).eq('tenant_id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  invalidateSite(slug);
  return { ok: true };
}

export async function deleteCategory(slug: string, id: string): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Catégorie invalide.');
  const admin = createSupabaseAdminClient();
  const { count } = await admin.from('products').select('id', { count: 'exact', head: true }).eq('category_id', id).eq('tenant_id', g.access.tenant.id);
  if ((count ?? 0) > 0) return fail('Cette catégorie contient encore des produits : déplacez-les ou supprimez-les d’abord.');
  const { error } = await admin.from('categories').delete().eq('id', id).eq('tenant_id', g.access.tenant.id);
  if (error) return fail('Suppression impossible.');
  invalidateSite(slug);
  return { ok: true };
}

type Table = 'categories' | 'products' | 'options';

/** Échange la position d'un élément avec son voisin (monter / descendre). */
async function swapOrder(table: Table, tenantId: string, id: string, dir: 'up' | 'down', scope?: { column: string; value: string }) {
  const admin = createSupabaseAdminClient();
  let q = admin.from(table).select('id, sort_order').eq('tenant_id', tenantId).order('sort_order').order('id');
  if (scope) q = q.eq(scope.column, scope.value);
  const { data } = await q;
  const rows = data ?? [];
  const index = rows.findIndex((r) => r.id === id);
  const other = rows[dir === 'up' ? index - 1 : index + 1];
  if (index < 0 || !other) return;
  // on renumérote proprement pour éviter les égalités
  const ordered = [...rows];
  [ordered[index], ordered[dir === 'up' ? index - 1 : index + 1]] = [ordered[dir === 'up' ? index - 1 : index + 1]!, ordered[index]!];
  await Promise.all(ordered.map((r, i) => (r.sort_order === i ? null : admin.from(table).update({ sort_order: i }).eq('id', r.id))));
}

export async function moveCategory(slug: string, id: string, dir: 'up' | 'down'): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Catégorie invalide.');
  await swapOrder('categories', g.access.tenant.id, id, dir);
  invalidateSite(slug);
  return { ok: true };
}

/* ------------------------------------------------------------------ produits */

const productSchema = z.object({
  id: idSchema.optional(),
  categoryId: idSchema,
  name: localized,
  description: optionalLocalized,
  priceCents: z.number().int().min(0).max(100_000),
  menuExtraCents: z.number().int().min(0).max(100_000).nullable(),
  imageUrl: imageField,
  allergens: z.array(text(30)).max(14),
  allergensDeclared: z.boolean(),
  isFeatured: z.boolean(),
  isAvailable: z.boolean(),
  ingredients: z.array(z.object({ key: text(60).optional(), fr: text(40).min(1), en: text(40).optional() })).max(12),
  origin: originField,
});

export type ProductInput = z.infer<typeof productSchema>;

export async function saveProduct(slug: string, input: ProductInput): Promise<ActionResult<{ id: string }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return fail('Vérifiez le nom et le prix du produit.');
  const v = parsed.data;
  const tenantId = g.access.tenant.id;
  const admin = createSupabaseAdminClient();
  if (!isOwnImage(v.imageUrl, tenantId)) return fail('Image non valide : envoyez-la depuis l’admin.');

  const { data: cat } = await admin.from('categories').select('id').eq('id', v.categoryId).eq('tenant_id', tenantId).maybeSingle();
  if (!cat) return fail('Catégorie introuvable.');

  const used = new Set<string>();
  const ingredients = v.ingredients.map((ing) => {
    let key = ing.key || slugify(ing.fr) || 'ingredient';
    while (used.has(key)) key = `${key}-${used.size}`;
    used.add(key);
    return { key, fr: ing.fr, ...(ing.en ? { en: ing.en } : {}) };
  });

  const row = {
    category_id: v.categoryId,
    name: clean(v.name),
    description: clean(v.description),
    price_cents: v.priceCents,
    menu_extra_cents: v.menuExtraCents,
    image_url: v.imageUrl,
    allergens: v.allergens,
    allergens_declared: v.allergens.length > 0 || v.allergensDeclared,
    is_featured: v.isFeatured,
    is_available: v.isAvailable,
    ingredients,
    ...(v.origin ? { origin: originValue(v.origin) } : {}),
  };

  if (v.id) {
    const { error } = await admin.from('products').update(row).eq('id', v.id).eq('tenant_id', tenantId);
    if (error) return fail('Enregistrement impossible.');
    invalidateSite(slug);
    return { ok: true, id: v.id };
  }
  const { data: last } = await admin.from('products').select('sort_order').eq('category_id', v.categoryId).order('sort_order', { ascending: false }).limit(1);
  const { data, error } = await admin
    .from('products')
    .insert({ ...row, tenant_id: tenantId, sort_order: (last?.[0]?.sort_order ?? -1) + 1 })
    .select('id')
    .single();
  if (error || !data) return fail('Création impossible.');
  invalidateSite(slug);
  return { ok: true, id: data.id };
}

/** Le gérant déclare qu'un produit (sans aucun allergène coché) ne contient aucun des 14 allergènes. */
export async function declareNoAllergen(slug: string, id: string): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Produit invalide.');
  const { data, error } = await createSupabaseAdminClient()
    .from('products')
    .update({ allergens_declared: true })
    .eq('id', id)
    .eq('tenant_id', g.access.tenant.id)
    .filter('allergens', 'eq', '{}')
    .select('id');
  if (error || !data?.length) return fail('Enregistrement impossible : rechargez la page.');
  invalidateSite(slug);
  return { ok: true };
}

/**
 * Une même chose existe souvent en deux endroits : « Coca » comme produit (vendu seul) ET comme choix de boisson d'un menu.
 * Une rupture doit valoir partout : on aligne la disponibilité de tout ce qui porte exactement le même nom (français).
 * Renvoie le nombre d'éléments alignés en plus de celui que le gérant a touché.
 */
async function syncAvailabilityByName(admin: ReturnType<typeof createSupabaseAdminClient>, tenantId: string, nameFr: string, available: boolean): Promise<number> {
  const name = nameFr.trim();
  if (!name) return 0;
  const [p, o] = await Promise.all([
    admin.from('products').update({ is_available: available }).eq('tenant_id', tenantId).eq('name->>fr', name).neq('is_available', available).select('id'),
    admin.from('options').update({ is_available: available }).eq('tenant_id', tenantId).eq('name->>fr', name).neq('is_available', available).select('id'),
  ]);
  return (p.data?.length ?? 0) + (o.data?.length ?? 0);
}

export async function setProductFlag(slug: string, id: string, field: 'is_available' | 'is_featured', value: boolean): Promise<ActionResult<{ synced: number }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success || (field !== 'is_available' && field !== 'is_featured')) return fail('Requête invalide.');
  const admin = createSupabaseAdminClient();
  const { data: row, error } = await admin.from('products').update(field === 'is_available' ? { is_available: value } : { is_featured: value }).eq('id', id).eq('tenant_id', g.access.tenant.id).select('name').maybeSingle();
  if (error) return fail('Enregistrement impossible.');
  const synced = field === 'is_available' && row ? await syncAvailabilityByName(admin, g.access.tenant.id, (row.name as { fr?: string }).fr ?? '', value) : 0;
  invalidateSite(slug);
  return { ok: true, synced };
}

export async function setProductPrice(slug: string, id: string, priceCents: number): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const price = z.number().int().min(0).max(100_000).safeParse(priceCents);
  if (!idSchema.safeParse(id).success || !price.success) return fail('Prix invalide.');
  const admin = createSupabaseAdminClient();
  const { data: before } = await admin.from('products').select('name, price_cents').eq('id', id).eq('tenant_id', g.access.tenant.id).maybeSingle();
  const { error } = await admin.from('products').update({ price_cents: price.data }).eq('id', id).eq('tenant_id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  await auditAccess(g.access, 'catalog.price_changed', { product: (before?.name as { fr?: string } | undefined)?.fr ?? id, from: before?.price_cents ?? null, to: price.data });
  invalidateSite(slug);
  return { ok: true };
}

export async function deleteProduct(slug: string, id: string): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Produit invalide.');
  const admin = createSupabaseAdminClient();
  const { data: before } = await admin.from('products').select('name').eq('id', id).eq('tenant_id', g.access.tenant.id).maybeSingle();
  const { error } = await admin.from('products').delete().eq('id', id).eq('tenant_id', g.access.tenant.id);
  if (error) return fail('Suppression impossible.');
  await auditAccess(g.access, 'catalog.product_deleted', { product: (before?.name as { fr?: string } | undefined)?.fr ?? id });
  invalidateSite(slug);
  return { ok: true };
}

export async function moveProduct(slug: string, id: string, dir: 'up' | 'down'): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Produit invalide.');
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from('products').select('category_id').eq('id', id).eq('tenant_id', g.access.tenant.id).maybeSingle();
  if (!data) return fail('Produit introuvable.');
  await swapOrder('products', g.access.tenant.id, id, dir, { column: 'category_id', value: data.category_id });
  invalidateSite(slug);
  return { ok: true };
}

/** Copie un produit avec ses ingrédients et ses groupes d'options (utile pour les tailles d'un tacos). */
export async function duplicateProduct(slug: string, id: string): Promise<ActionResult<{ id: string }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Produit invalide.');
  const admin = createSupabaseAdminClient();
  const tenantId = g.access.tenant.id;
  const { data: src } = await admin.from('products').select('*').eq('id', id).eq('tenant_id', tenantId).maybeSingle();
  if (!src) return fail('Produit introuvable.');
  const name = src.name as { fr: string; en?: string };
  const { data: copy, error } = await admin
    .from('products')
    .insert({
      tenant_id: tenantId,
      category_id: src.category_id,
      name: { ...name, fr: `${name.fr} (copie)`, ...(name.en ? { en: `${name.en} (copy)` } : {}) },
      description: src.description,
      ingredients: src.ingredients,
      price_cents: src.price_cents,
      menu_extra_cents: src.menu_extra_cents,
      image_url: src.image_url,
      allergens: src.allergens,
      allergens_declared: src.allergens_declared,
      origin: src.origin,
      is_available: src.is_available,
      is_featured: false,
      sort_order: src.sort_order + 1,
    })
    .select('id')
    .single();
  if (error || !copy) return fail('Duplication impossible.');
  const { data: links } = await admin.from('product_option_groups').select('*').eq('product_id', id);
  if (links?.length) {
    await admin.from('product_option_groups').insert(links.map((l) => ({ ...l, product_id: copy.id })));
  }
  invalidateSite(slug);
  return { ok: true, id: copy.id };
}

/* ------------------------------------------------------------------ groupes d'options liés à un produit (règles de choix : le gérant décide, y compris la répétition d'un même choix) */

const linkSchema = z.object({
  groupId: idSchema,
  menuOnly: z.boolean(),
  min: z.number().int().min(0).max(20).nullable(),
  max: z.number().int().min(1).max(20).nullable(),
  free: z.number().int().min(0).max(20).nullable(),
  repeat: z.boolean().nullable(),
});

export async function saveProductGroups(slug: string, productId: string, links: z.infer<typeof linkSchema>[]): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = z.array(linkSchema).max(12).safeParse(links);
  if (!idSchema.safeParse(productId).success || !parsed.success) return fail('Requête invalide.');
  const tenantId = g.access.tenant.id;
  const admin = createSupabaseAdminClient();

  const { data: product } = await admin.from('products').select('id').eq('id', productId).eq('tenant_id', tenantId).maybeSingle();
  if (!product) return fail('Produit introuvable.');
  const { data: groups } = await admin.from('option_groups').select('id, min_select, max_select').eq('tenant_id', tenantId);
  const byId = new Map((groups ?? []).map((x) => [x.id, x]));
  const seen = new Set<string>();
  for (const l of parsed.data) {
    const base = byId.get(l.groupId);
    if (!base || seen.has(l.groupId)) return fail('Groupe d’options invalide ou en double.');
    seen.add(l.groupId);
    const min = l.min ?? base.min_select;
    const max = l.max ?? base.max_select;
    if (min > max) return fail('Dans un groupe, le minimum ne peut pas dépasser le maximum.');
  }

  await admin.from('product_option_groups').delete().eq('product_id', productId);
  if (parsed.data.length > 0) {
    const { error } = await admin.from('product_option_groups').insert(
      parsed.data.map((l, i) => ({
        product_id: productId,
        group_id: l.groupId,
        tenant_id: tenantId,
        sort_order: i,
        menu_only: l.menuOnly,
        min_select: l.min,
        max_select: l.max,
        free_count: l.free,
        allow_repeat: l.repeat,
      })),
    );
    if (error) return fail('Enregistrement impossible.');
  }
  invalidateSite(slug);
  return { ok: true };
}

/* ------------------------------------------------------------------ groupes d'options et options */

const optionSchema = z.object({
  id: idSchema.optional(),
  name: localized,
  priceCents: z.number().int().min(0).max(100_000),
  isDefault: z.boolean(),
  isAvailable: z.boolean(),
  imageUrl: imageField,
  origin: originField,
});

const groupSchema = z.object({
  id: idSchema.optional(),
  name: localized,
  rules: z
    .object({
      min: z.number().int().min(0).max(20),
      max: z.number().int().min(1).max(20),
      freeCount: z.number().int().min(0).max(20),
      allowRepeat: z.boolean(),
    })
    .optional(),
  options: z.array(optionSchema).max(60),
});

export type GroupInput = z.infer<typeof groupSchema>;

/**
 * Enregistre un groupe, ses règles de choix (min, max, offerts, répétition) et ses options d'un seul bloc.
 * Le gérant règle tout lui-même : c'est sa carte (sauces obligatoires ou non, nombre de sauces, nouvelles options…).
 */
export async function saveGroup(slug: string, input: GroupInput): Promise<ActionResult<{ id: string }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = groupSchema.safeParse(input);
  if (!parsed.success) return fail('Vérifiez les noms et les prix.');
  const v = parsed.data;
  const tenantId = g.access.tenant.id;
  const admin = createSupabaseAdminClient();
  if (v.options.some((o) => !isOwnImage(o.imageUrl, tenantId))) return fail('Image non valide : envoyez-la depuis l’admin.');

  if (v.rules && v.rules.min > v.rules.max) return fail('Le minimum ne peut pas dépasser le maximum.');

  let groupId = v.id;
  if (groupId) {
    const { data: existing } = await admin.from('option_groups').select('id').eq('id', groupId).eq('tenant_id', tenantId).maybeSingle();
    if (!existing) return fail('Groupe introuvable.');
    const patch: Database['public']['Tables']['option_groups']['Update'] = { name: clean(v.name) };
    if (v.rules) {
      patch.min_select = v.rules.min;
      patch.max_select = v.rules.max;
      patch.free_count = v.rules.freeCount;
      patch.allow_repeat = v.rules.allowRepeat;
    }
    const { error } = await admin.from('option_groups').update(patch).eq('id', groupId);
    if (error) return fail('Enregistrement impossible.');
  } else {
    if (!v.rules) return fail('Indiquez la règle de choix du groupe.');
    const { data: last } = await admin.from('option_groups').select('sort_order').eq('tenant_id', tenantId).order('sort_order', { ascending: false }).limit(1);
    const { data, error } = await admin
      .from('option_groups')
      .insert({
        tenant_id: tenantId,
        name: clean(v.name),
        min_select: v.rules.min,
        max_select: v.rules.max,
        free_count: v.rules.freeCount,
        allow_repeat: v.rules.allowRepeat,
        sort_order: (last?.[0]?.sort_order ?? -1) + 1,
      })
      .select('id')
      .single();
    if (error || !data) return fail('Création impossible.');
    groupId = data.id;
  }

  // options : suppression de celles retirées, mise à jour, création
  const { data: current } = await admin.from('options').select('id').eq('group_id', groupId);
  const keep = new Set(v.options.map((o) => o.id).filter(Boolean) as string[]);
  const removed = (current ?? []).map((o) => o.id).filter((id) => !keep.has(id));
  if (removed.length) await admin.from('options').delete().in('id', removed).eq('group_id', groupId);

  const currentIds = new Set((current ?? []).map((o) => o.id));
  for (const [i, o] of v.options.entries()) {
    const row = { name: clean(o.name), price_cents: o.priceCents, is_default: o.isDefault, is_available: o.isAvailable, sort_order: i, image_url: o.imageUrl, ...(o.origin ? { origin: originValue(o.origin) } : {}) };
    if (o.id && currentIds.has(o.id)) {
      await admin.from('options').update(row).eq('id', o.id).eq('group_id', groupId);
    } else {
      await admin.from('options').insert({ ...row, tenant_id: tenantId, group_id: groupId });
    }
  }
  invalidateSite(slug);
  return { ok: true, id: groupId };
}

export async function deleteGroup(slug: string, id: string): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Groupe invalide.');
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('option_groups').delete().eq('id', id).eq('tenant_id', g.access.tenant.id);
  if (error) return fail('Suppression impossible.');
  await auditAccess(g.access, 'catalog.group_deleted', { group: id });
  invalidateSite(slug);
  return { ok: true };
}

/** Rupture express d'une option (« plus de merguez ») : un clic, effet immédiat sur le site. */
export async function setOptionAvailable(slug: string, id: string, available: boolean): Promise<ActionResult<{ synced: number }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Option invalide.');
  const admin = createSupabaseAdminClient();
  const { data: row, error } = await admin.from('options').update({ is_available: available }).eq('id', id).eq('tenant_id', g.access.tenant.id).select('name').maybeSingle();
  if (error) return fail('Enregistrement impossible.');
  const synced = row ? await syncAvailabilityByName(admin, g.access.tenant.id, (row.name as { fr?: string }).fr ?? '', available) : 0;
  invalidateSite(slug);
  return { ok: true, synced };
}

/**
 * Applique la règle de choix d'un groupe (ex. « 2 sauces obligatoires ») à TOUS les produits de la même catégorie.
 * Les produits qui n'avaient pas ce groupe le reçoivent ; les autres gardent leur ordre et leur réglage « menu seulement ».
 */
export async function applyGroupToCategory(slug: string, productId: string, link: z.infer<typeof linkSchema>): Promise<ActionResult<{ count: number }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = linkSchema.safeParse(link);
  if (!idSchema.safeParse(productId).success || !parsed.success) return fail('Requête invalide.');
  const l = parsed.data;
  const tenantId = g.access.tenant.id;
  const admin = createSupabaseAdminClient();

  const { data: product } = await admin.from('products').select('id, category_id').eq('id', productId).eq('tenant_id', tenantId).maybeSingle();
  if (!product) return fail('Produit introuvable.');
  const { data: group } = await admin.from('option_groups').select('id, min_select, max_select').eq('id', l.groupId).eq('tenant_id', tenantId).maybeSingle();
  if (!group) return fail('Groupe d’options invalide.');
  if ((l.min ?? group.min_select) > (l.max ?? group.max_select)) return fail('Le minimum ne peut pas dépasser le maximum.');

  const { data: others } = await admin.from('products').select('id').eq('category_id', product.category_id).eq('tenant_id', tenantId).neq('id', productId);
  const ids = (others ?? []).map((p) => p.id);
  if (ids.length === 0) return { ok: true, count: 0 };

  const { data: existing } = await admin.from('product_option_groups').select('product_id').eq('group_id', l.groupId).in('product_id', ids);
  const has = new Set((existing ?? []).map((r) => r.product_id));
  const rule = { min_select: l.min, max_select: l.max, free_count: l.free, allow_repeat: l.repeat };

  if (has.size > 0) {
    const { error } = await admin.from('product_option_groups').update(rule).eq('group_id', l.groupId).in('product_id', [...has]);
    if (error) return fail('Enregistrement impossible.');
  }
  const missing = ids.filter((id) => !has.has(id));
  if (missing.length > 0) {
    const { data: orders } = await admin.from('product_option_groups').select('product_id, sort_order').in('product_id', missing);
    const next = new Map<string, number>();
    for (const r of orders ?? []) next.set(r.product_id, Math.max(next.get(r.product_id) ?? 0, r.sort_order + 1));
    const { error } = await admin.from('product_option_groups').insert(
      missing.map((id) => ({ product_id: id, group_id: l.groupId, tenant_id: tenantId, sort_order: next.get(id) ?? 0, menu_only: l.menuOnly, ...rule })),
    );
    if (error) return fail('Enregistrement impossible.');
  }
  await auditAccess(g.access, 'catalog.rule_applied_to_category', { product: productId, group: l.groupId, count: ids.length });
  invalidateSite(slug);
  return { ok: true, count: ids.length };
}

/** Une photo envoyée est appliquée tout de suite sur le site : pas besoin de penser à « Enregistrer ». */
export async function setProductImage(slug: string, id: string, imageUrl: string | null): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Produit invalide.');
  if (!isOwnImage(imageUrl, g.access.tenant.id)) return fail('Image non valide : envoyez-la depuis l’admin.');
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('products').update({ image_url: imageUrl }).eq('id', id).eq('tenant_id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  invalidateSite(slug);
  return { ok: true };
}

export async function setOptionImage(slug: string, id: string, imageUrl: string | null): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Option invalide.');
  if (!isOwnImage(imageUrl, g.access.tenant.id)) return fail('Image non valide : envoyez-la depuis l’admin.');
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('options').update({ image_url: imageUrl }).eq('id', id).eq('tenant_id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  invalidateSite(slug);
  return { ok: true };
}

/* ------------------------------------------------------------------ images */

const MAX_BYTES = 3 * 1024 * 1024;
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Envoie une image (logo, visuel, photo produit) dans le stockage du snack et renvoie son adresse publique. */
export async function uploadImage(slug: string, formData: FormData): Promise<ActionResult<{ url: string }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const file = formData.get('file');
  if (!(file instanceof File)) return fail('Aucun fichier reçu.');
  const ext = TYPES[file.type];
  if (!ext) return fail('Format non accepté (JPEG, PNG ou WebP).');
  if (file.size > MAX_BYTES) return fail('Image trop lourde (3 Mo maximum).');

  // le type annoncé par le navigateur ne suffit pas : on vérifie les premiers octets du fichier
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isWebp = head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50;
  const matches = (ext === 'jpg' && isJpeg) || (ext === 'png' && isPng) || (ext === 'webp' && isWebp);
  if (!matches) return fail('Ce fichier n’est pas une vraie image JPEG, PNG ou WebP.');

  const admin = createSupabaseAdminClient();
  const path = `${g.access.tenant.id}/${randomUUID()}.${ext}`;
  const { error } = await admin.storage.from('tenant-assets').upload(path, file, { contentType: file.type, cacheControl: '31536000' });
  if (error) return fail('Envoi impossible.');
  const { data } = admin.storage.from('tenant-assets').getPublicUrl(path);
  return { ok: true, url: data.publicUrl };
}
