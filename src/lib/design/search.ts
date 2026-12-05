import type { CatalogCategory, CatalogProduct } from '@/lib/catalog/types';

/** Minuscules et sans accents : « Crème brûlée » se trouve en tapant « creme brulee ». */
export function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}

/** Le produit correspond-il à la recherche (tous les mots, dans le nom, la description ou la catégorie) ? */
export function matchesQuery(product: CatalogProduct, category: CatalogCategory | undefined, query: string): boolean {
  const q = fold(query);
  if (!q) return true;
  const haystack = fold(
    [product.name.fr, product.name.en ?? '', product.description.fr, product.description.en ?? '', category?.name.fr ?? '', category?.name.en ?? ''].join(' '),
  );
  return q.split(' ').every((w) => haystack.includes(w));
}
