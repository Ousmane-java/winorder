import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import type { Localized } from '@/i18n/config';
import { resolveVisual } from '@/lib/visuals';
import type {
  Catalog,
  CatalogCategory,
  CatalogGroup,
  CatalogProduct,
  GroupRules,
  Ingredient,
  ProductGroupLink,
} from '@/lib/catalog/types';

type Tables = Database['public']['Tables'];
type Row<T extends keyof Tables> = Tables[T]['Row'];

export function asLocalized(value: unknown, fallback = ''): Localized {
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    const fr = typeof v.fr === 'string' ? v.fr : fallback;
    const en = typeof v.en === 'string' && v.en.trim() ? v.en : undefined;
    return en ? { fr, en } : { fr };
  }
  return { fr: fallback };
}

/** Origine saisie par le gérant ({ fr, en }) : null si vide. */
export function asOrigin(value: unknown): Localized | null {
  const l = asLocalized(value);
  return l.fr.trim() || l.en ? l : null;
}

function asIngredients(value: unknown): Ingredient[] {
  if (!Array.isArray(value)) return [];
  const out: Ingredient[] = [];
  for (const item of value) {
    if (item && typeof item === 'object') {
      const v = item as Record<string, unknown>;
      if (typeof v.key === 'string' && typeof v.fr === 'string') {
        out.push({ key: v.key, fr: v.fr, en: typeof v.en === 'string' && v.en ? v.en : undefined });
      }
    }
  }
  return out;
}

export type CatalogRows = {
  categories: Row<'categories'>[];
  products: Row<'products'>[];
  groups: Row<'option_groups'>[];
  options: Row<'options'>[];
  links: Row<'product_option_groups'>[];
};

export async function fetchCatalogRows(
  client: SupabaseClient<Database>,
  tenantId: string,
): Promise<CatalogRows> {
  const [categories, products, groups, options, links] = await Promise.all([
    client.from('categories').select('*').eq('tenant_id', tenantId).order('sort_order'),
    client.from('products').select('*').eq('tenant_id', tenantId).order('sort_order'),
    client.from('option_groups').select('*').eq('tenant_id', tenantId).order('sort_order'),
    client.from('options').select('*').eq('tenant_id', tenantId).order('sort_order'),
    client.from('product_option_groups').select('*').eq('tenant_id', tenantId).order('sort_order'),
  ]);
  for (const res of [categories, products, groups, options, links]) {
    if (res.error) throw new Error(res.error.message);
  }
  return {
    categories: categories.data ?? [],
    products: products.data ?? [],
    groups: groups.data ?? [],
    options: options.data ?? [],
    links: links.data ?? [],
  };
}

/** Transforme les lignes de base en catalogue prêt à afficher (règles produit déjà résolues). */
export function buildCatalog(rows: CatalogRows): Catalog {
  const groups: Record<string, CatalogGroup> = {};
  for (const g of rows.groups) {
    groups[g.id] = {
      id: g.id,
      name: asLocalized(g.name),
      defaults: {
        min: g.min_select,
        max: g.max_select,
        freeCount: g.free_count,
        allowRepeat: g.allow_repeat,
      },
      options: rows.options
        .filter((o) => o.group_id === g.id)
        .map((o) => ({
          id: o.id,
          name: asLocalized(o.name),
          priceCents: o.price_cents,
          isDefault: o.is_default,
          isAvailable: o.is_available,
          imageUrl: o.image_url,
          visual: resolveVisual({ name: asLocalized(o.name), of: 'option', parent: asLocalized(g.name), explicit: o.visual }),
          origin: asOrigin(o.origin),
        })),
    };
  }

  const activeCategoryIds = new Set(rows.categories.filter((c) => c.is_active).map((c) => c.id));

  /** Un groupe peut-il satisfaire son minimum avec les options encore disponibles ? */
  const canSatisfy = (groupId: string, rules: GroupRules) => {
    const available = (groups[groupId]?.options ?? []).filter((o) => o.isAvailable).length;
    const capacity = rules.allowRepeat ? (available > 0 ? Infinity : 0) : available;
    return capacity >= rules.min;
  };

  const products: CatalogProduct[] = rows.products
    .filter((p) => activeCategoryIds.has(p.category_id))
    .map((p) => {
      const links: ProductGroupLink[] = rows.links
        .filter((l) => l.product_id === p.id && groups[l.group_id])
        .map((l) => {
          const base = groups[l.group_id]!.defaults;
          const min = l.min_select ?? base.min;
          const max = Math.max(l.max_select ?? base.max, min, 1);
          return {
            groupId: l.group_id,
            menuOnly: l.menu_only,
            rules: {
              min,
              max,
              freeCount: l.free_count ?? base.freeCount,
              allowRepeat: l.allow_repeat ?? base.allowRepeat,
            },
          };
        });

      const orderable =
        p.is_available && links.filter((l) => !l.menuOnly).every((l) => canSatisfy(l.groupId, l.rules));
      const menuOrderable =
        p.menu_extra_cents != null && orderable && links.filter((l) => l.menuOnly).every((l) => canSatisfy(l.groupId, l.rules));

      return {
        id: p.id,
        categoryId: p.category_id,
        name: asLocalized(p.name),
        description: asLocalized(p.description),
        ingredients: asIngredients(p.ingredients),
        priceCents: p.price_cents,
        menuExtraCents: p.menu_extra_cents,
        imageUrl: p.image_url,
        visual: resolveVisual({
          name: asLocalized(p.name),
          of: 'product',
          parent: asLocalized(rows.categories.find((c) => c.id === p.category_id)?.name),
          explicit: p.visual,
        }),
        origin: asOrigin(p.origin),
        allergens: p.allergens,
        allergensDeclared: p.allergens_declared,
        isAvailable: p.is_available,
        isFeatured: p.is_featured,
        orderable,
        menuOrderable,
        groups: links,
      };
    });

  return {
    categories: rows.categories
      .filter((c) => c.is_active)
      .map((c) => ({
        id: c.id,
        name: asLocalized(c.name),
        imageUrl: c.image_url,
        visual: resolveVisual({ name: asLocalized(c.name), of: 'category', explicit: c.visual }),
        upsellMode: c.upsell_mode as CatalogCategory['upsellMode'],
      })),
    products,
    groups,
  };
}

export async function fetchCatalog(client: SupabaseClient<Database>, tenantId: string): Promise<Catalog> {
  return buildCatalog(await fetchCatalogRows(client, tenantId));
}
