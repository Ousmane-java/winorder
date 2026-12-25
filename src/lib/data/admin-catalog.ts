import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Localized } from '@/i18n/config';
import { asLocalized, asOrigin, fetchCatalogRows, type CatalogRows } from './catalog';

export type AdminCategory = { id: string; name: Localized; imageUrl: string | null; sortOrder: number; isActive: boolean; upsellMode: 'none' | 'always' | 'alone_only' | 'with_main'; productCount: number };
export type AdminProductRow = {
  id: string;
  categoryId: string;
  name: Localized;
  description: Localized;
  priceCents: number;
  menuExtraCents: number | null;
  imageUrl: string | null;
  allergens: string[];
  allergensDeclared: boolean;
  isAvailable: boolean;
  isFeatured: boolean;
  ingredients: { key: string; fr: string; en?: string }[];
  /** origine de la viande (FR/EN), texte vide si non renseignée */
  origin: Localized;
  groupCount: number;
};
export type AdminOption = { id: string; name: Localized; priceCents: number; isDefault: boolean; isAvailable: boolean; imageUrl: string | null; origin: Localized };
export type AdminGroup = {
  id: string;
  name: Localized;
  min: number;
  max: number;
  freeCount: number;
  allowRepeat: boolean;
  options: AdminOption[];
  usedBy: { id: string; name: Localized }[];
};
export type AdminLink = { groupId: string; menuOnly: boolean; min: number | null; max: number | null; free: number | null; repeat: boolean | null };

export type AdminCatalog = {
  categories: AdminCategory[];
  products: AdminProductRow[];
  groups: AdminGroup[];
  links: Record<string, AdminLink[]>;
};

/** Mise en forme pour l'admin : règles de choix (min, max, offerts, répétition) de chaque produit comprises. */
function toAdminCatalog(rows: CatalogRows): AdminCatalog {
  const links: Record<string, AdminLink[]> = {};
  for (const l of rows.links) {
    (links[l.product_id] ??= []).push({ groupId: l.group_id, menuOnly: l.menu_only, min: l.min_select, max: l.max_select, free: l.free_count, repeat: l.allow_repeat });
  }
  const productCountByCategory = new Map<string, number>();
  for (const p of rows.products) productCountByCategory.set(p.category_id, (productCountByCategory.get(p.category_id) ?? 0) + 1);

  return {
    categories: rows.categories.map((c) => ({
      id: c.id,
      name: asLocalized(c.name),
      imageUrl: c.image_url,
      sortOrder: c.sort_order,
      isActive: c.is_active,
      upsellMode: c.upsell_mode as AdminCategory['upsellMode'],
      productCount: productCountByCategory.get(c.id) ?? 0,
    })),
    products: rows.products.map((p) => ({
      id: p.id,
      categoryId: p.category_id,
      name: asLocalized(p.name),
      description: asLocalized(p.description),
      priceCents: p.price_cents,
      menuExtraCents: p.menu_extra_cents,
      imageUrl: p.image_url,
      allergens: p.allergens,
      allergensDeclared: p.allergens_declared,
      isAvailable: p.is_available,
      isFeatured: p.is_featured,
      ingredients: (Array.isArray(p.ingredients) ? p.ingredients : []).flatMap((i) => {
        const v = (i ?? {}) as Record<string, unknown>;
        return typeof v.key === 'string' && typeof v.fr === 'string'
          ? [{ key: v.key, fr: v.fr, en: typeof v.en === 'string' ? v.en : undefined }]
          : [];
      }),
      origin: asOrigin(p.origin) ?? { fr: '' },
      groupCount: links[p.id]?.length ?? 0,
    })),
    groups: rows.groups.map((g) => ({
      id: g.id,
      name: asLocalized(g.name),
      min: g.min_select,
      max: g.max_select,
      freeCount: g.free_count,
      allowRepeat: g.allow_repeat,
      options: rows.options
        .filter((o) => o.group_id === g.id)
        .map((o) => ({ id: o.id, name: asLocalized(o.name), priceCents: o.price_cents, isDefault: o.is_default, isAvailable: o.is_available, imageUrl: o.image_url, origin: asOrigin(o.origin) ?? { fr: '' } })),
      usedBy: rows.links
        .filter((l) => l.group_id === g.id)
        .flatMap((l) => {
          const p = rows.products.find((x) => x.id === l.product_id);
          return p ? [{ id: p.id, name: asLocalized(p.name) }] : [];
        }),
    })),
    links,
  };
}

export async function loadAdminCatalog(tenantId: string): Promise<AdminCatalog> {
  return toAdminCatalog(await fetchCatalogRows(createSupabaseAdminClient(), tenantId));
}
