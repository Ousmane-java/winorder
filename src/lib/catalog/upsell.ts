import type { Catalog, CatalogCategory, CatalogProduct } from './types';

const rank = (c: CatalogCategory) => (c.upsellMode === 'always' ? 0 : c.upsellMode === 'alone_only' ? 1 : 2);

/**
 * Que proposer au client avant le paiement ? Toujours ce qui lui MANQUE, que son produit soit pris seul ou en menu :
 * - « always » (ex. desserts) : après tout produit ;
 * - « alone_only » (ex. frites, boissons) : seulement si le produit est pris seul (un menu les contient déjà) ;
 * - « with_main » (ex. suppléments) : après un plat (tacos, burger…), seul ou en menu, mais pas après une boisson ou un dessert.
 * Une catégorie déjà présente dans le panier n'est pas reproposée. Le gérant règle le mode de chaque catégorie.
 */
export function upsellCandidates(
  catalog: Catalog,
  product: CatalogProduct,
  isMenu: boolean,
  cartCategoryIds: string[],
): { category: CatalogCategory; products: CatalogProduct[] }[] {
  const inCart = new Set([...cartCategoryIds, product.categoryId]);
  const own = catalog.categories.find((c) => c.id === product.categoryId);
  const isMain = !own || own.upsellMode === 'none';
  return catalog.categories
    .filter((cat) => {
      if (inCart.has(cat.id)) return false;
      if (cat.upsellMode === 'always') return true;
      if (cat.upsellMode === 'alone_only') return !isMenu;
      if (cat.upsellMode === 'with_main') return isMain;
      return false;
    })
    .map((cat) => ({ category: cat, products: catalog.products.filter((p) => p.categoryId === cat.id && p.isAvailable && p.orderable) }))
    .filter((g) => g.products.length > 0)
    // le dessert d'abord (proposé quoi qu'on prenne), puis ce qui complète un plat seul, puis les suppléments ; l'ordre de la carte sinon
    .sort((a, b) => rank(a.category) - rank(b.category));
}
