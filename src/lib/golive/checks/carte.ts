import type { GoLiveCheck } from '../types';

const pct = (part: number, total: number) => (total === 0 ? 0 : Math.round((part / total) * 100));

/** Au moins 3 produits disponibles et une catégorie active : sinon le site serait vide. */
export const carteCheck: GoLiveCheck = {
  key: 'catalog',
  label: 'Carte',
  level: 'blocking',
  group: 'carte',
  run: ({ tenant, products, activeCategories }) => {
    const available = products.filter((p) => p.is_available).length;
    const ok = available >= 3 && activeCategories >= 1;
    return {
      ok,
      detail: ok
        ? `${products.length} produit(s) dont ${available} disponible(s), ${activeCategories} catégorie(s) active(s).`
        : products.length === 0
          ? 'La carte est vide : ajoute des produits ou importe un fichier tableur.'
          : `Il faut au moins 3 produits disponibles et 1 catégorie active (actuellement ${available} et ${activeCategories}).`,
      href: ok ? undefined : `/admin/${tenant.slug}/catalog`,
    };
  },
};

export const prixCheck: GoLiveCheck = {
  key: 'prices',
  label: 'Prix renseignés',
  level: 'blocking',
  group: 'carte',
  run: ({ tenant, products }) => {
    const zero = products.filter((p) => p.price_cents === 0).length;
    const ok = products.length > 0 && zero === 0;
    return {
      ok,
      detail: products.length === 0 ? 'Aucun produit, donc aucun prix.' : zero > 0 ? `${zero} produit(s) à 0 €.` : 'Tous les produits ont un prix.',
      href: ok ? undefined : `/admin/${tenant.slug}/catalog`,
    };
  },
};

/** Allergènes : il n'existe pas de case « aucun allergène vérifié » ; on regarde donc la part de produits qui en déclarent au moins un. */
export const allergenesCheck: GoLiveCheck = {
  key: 'allergens',
  label: 'Allergènes',
  level: 'warning',
  group: 'carte',
  run: ({ tenant, products }) => {
    const withAllergens = products.filter((p) => p.allergens.length > 0).length;
    const share = pct(withAllergens, products.length);
    const ok = products.length > 0 && share >= 50;
    return {
      ok,
      detail: products.length === 0 ? 'Aucun produit.' : `${share} % des produits ont leurs allergènes renseignés. Ils sont à afficher avant l’achat : vérifie chaque produit (les boissons peuvent légitimement n’en avoir aucun).`,
      href: ok ? undefined : `/admin/${tenant.slug}/catalog`,
    };
  },
};

export const photosCheck: GoLiveCheck = {
  key: 'photos',
  label: 'Photos',
  level: 'warning',
  group: 'image',
  run: ({ tenant, products, options }) => {
    const total = products.length + options.length;
    const done = products.filter((p) => p.image_url).length + options.filter((o) => o.image_url).length;
    const productsWithout = products.filter((p) => !p.image_url).length;
    const ok = pct(done, total) >= 80;
    return {
      ok,
      detail: `${pct(done, total)} % de la carte a sa vraie photo (illustration sinon) ; ${pct(productsWithout, products.length)} % des produits n’ont pas de photo.`,
      href: ok ? undefined : `/admin/${tenant.slug}/catalog`,
    };
  },
};
