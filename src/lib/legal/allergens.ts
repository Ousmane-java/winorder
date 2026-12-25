import { loc, type Locale } from '@/i18n/config';
import type { Catalog } from '@/lib/catalog/types';
import { ALLERGEN_KEYS } from './platform';
import { isMeatGroupName } from './meat';

export type AllergenRow = { id: string; name: string; allergens: string[]; declared: boolean; origin: string | null; available: boolean };
export type AllergenSheet = {
  categories: { id: string; name: string; products: AllergenRow[] }[];
  /** viandes (produits ou options) dont l'origine est renseignée */
  origins: { group: string | null; name: string; origin: string }[];
  /** nombre de produits dont le snack n'a rien renseigné */
  undeclared: number;
};

const KNOWN = new Set<string>(ALLERGEN_KEYS);

/** Tableau allergènes / origines d'un snack à partir de son catalogue public. Seuls les 14 allergènes réglementaires sont retenus. */
export function buildAllergenSheet(catalog: Catalog, locale: Locale): AllergenSheet {
  const categories = catalog.categories
    .map((c) => ({
      id: c.id,
      name: loc(c.name, locale),
      products: catalog.products
        .filter((p) => p.categoryId === c.id)
        .map((p) => ({
          id: p.id,
          name: loc(p.name, locale),
          allergens: ALLERGEN_KEYS.filter((k) => p.allergens.includes(k)) as string[],
          declared: p.allergensDeclared || p.allergens.some((a) => KNOWN.has(a)),
          origin: p.origin ? loc(p.origin, locale) || null : null,
          available: p.isAvailable,
        })),
    }))
    .filter((c) => c.products.length > 0);

  const origins: AllergenSheet['origins'] = [];
  for (const g of Object.values(catalog.groups)) {
    if (!isMeatGroupName(g.name.fr)) continue;
    for (const o of g.options) if (o.origin) origins.push({ group: loc(g.name, locale), name: loc(o.name, locale), origin: loc(o.origin, locale) });
  }
  for (const p of catalog.products) if (p.origin) origins.push({ group: null, name: loc(p.name, locale), origin: loc(p.origin, locale) });

  const undeclared = categories.reduce((n, c) => n + c.products.filter((p) => !p.declared).length, 0);
  return { categories, origins, undeclared };
}
