import type { CatalogProduct } from '@/lib/catalog/types';

/** Faut-il ouvrir la fiche (choix, menu, ingrédients) ou peut-on ajouter directement ? */
export function needsConfig(p: CatalogProduct): boolean {
  return p.menuExtraCents != null || p.groups.some((g) => !g.menuOnly) || p.ingredients.length > 0;
}
