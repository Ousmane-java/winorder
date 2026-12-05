import type { Catalog } from '@/lib/catalog/types';

/** Un groupe d'options de viandes (« Viandes », « Meats »…). */
export function isMeatGroupName(nameFr: string): boolean {
  return /viande|meat/i.test(nameFr);
}

/** Produits clairement végétariens : jamais d'origine de viande exigée. */
const VEGGIE = /v[ée]g[ée]tarien|vegan|veggie|vegetarian/i;

export type MeatGap = {
  /** options de viande disponibles sans origine : { groupe, nom } */
  options: { group: string; name: string }[];
  /** produits à viande fixe (burger, sandwich, galette…) sans origine */
  products: string[];
};

/**
 * Viandes dont l'origine n'est pas renseignée.
 * - une option d'un groupe de viandes (choisie par le client) porte sa propre origine ;
 * - un produit à viande fixe (burger, sandwich, galette) porte la sienne, sauf s'il propose déjà un groupe de viandes ;
 * - les produits indisponibles et les produits végétariens sont ignorés.
 */
export function meatWithoutOrigin(catalog: Catalog): MeatGap {
  const meatGroupIds = new Set(
    Object.values(catalog.groups)
      .filter((g) => isMeatGroupName(g.name.fr))
      .map((g) => g.id),
  );
  const options: MeatGap['options'] = [];
  for (const gid of meatGroupIds) {
    const group = catalog.groups[gid]!;
    for (const o of group.options) {
      if (o.isAvailable && !o.origin) options.push({ group: group.name.fr, name: o.name.fr });
    }
  }
  const products: string[] = [];
  for (const p of catalog.products) {
    if (!p.isAvailable || p.origin) continue;
    if (!['burger', 'sandwich', 'wrap'].includes(p.visual.kind)) continue;
    if (VEGGIE.test(p.name.fr)) continue;
    if (p.groups.some((l) => meatGroupIds.has(l.groupId))) continue;
    products.push(p.name.fr);
  }
  return { options, products };
}
