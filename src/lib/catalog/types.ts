import type { Localized } from '@/i18n/config';
import type { Visual } from '@/lib/visuals';

export type Ingredient = { key: string; fr: string; en?: string };

export type CatalogOption = {
  id: string;
  name: Localized;
  priceCents: number;
  isDefault: boolean;
  isAvailable: boolean;
  imageUrl: string | null;
  /** illustration de secours si pas de photo */
  visual: Visual;
  /** origine (ex. « Bœuf : France »), pour les viandes ; null si non renseignée */
  origin: Localized | null;
};

/** Règles d'un groupe d'options (déjà résolues : réglage du produit, sinon celui du groupe). */
export type GroupRules = {
  min: number;
  max: number;
  freeCount: number;
  allowRepeat: boolean;
};

export type CatalogGroup = {
  id: string;
  name: Localized;
  options: CatalogOption[];
  defaults: GroupRules;
};

export type ProductGroupLink = {
  groupId: string;
  menuOnly: boolean;
  rules: GroupRules;
};

export type CatalogProduct = {
  id: string;
  categoryId: string;
  name: Localized;
  description: Localized;
  ingredients: Ingredient[];
  priceCents: number;
  menuExtraCents: number | null;
  imageUrl: string | null;
  visual: Visual;
  /** origine de la viande du produit (ex. « Bœuf : France »), null si non renseignée */
  origin: Localized | null;
  allergens: string[];
  /** false : le snack n'a rien renseigné (à ne JAMAIS présenter comme « sans allergène ») */
  allergensDeclared: boolean;
  isAvailable: boolean;
  isFeatured: boolean;
  /** Peut-on commander ce produit seul ? (indisponible si un groupe obligatoire est épuisé) */
  orderable: boolean;
  /** Le menu est-il possible ? */
  menuOrderable: boolean;
  groups: ProductGroupLink[];
};

/**
 * Quand proposer les produits de cette catégorie avant le paiement :
 * none = jamais (ce sont les plats) · always = après tout produit · alone_only = si le produit est pris seul (frites, boisson)
 * · with_main = après un plat, seul ou en menu (suppléments).
 */
export type UpsellMode = 'none' | 'always' | 'alone_only' | 'with_main';

export type CatalogCategory = {
  id: string;
  name: Localized;
  imageUrl: string | null;
  visual: Visual;
  upsellMode: UpsellMode;
};

export type Catalog = {
  categories: CatalogCategory[];
  products: CatalogProduct[];
  groups: Record<string, CatalogGroup>;
};

/** Choix du client pour un groupe : liste ordonnée (l'ordre compte pour les choix gratuits). */
export type GroupSelection = { optionId: string; qty: number }[];
export type LineSelections = Record<string, GroupSelection>;

export type LineConfig = {
  productId: string;
  isMenu: boolean;
  quantity: number;
  selections: LineSelections;
  /** clés des ingrédients retirés */
  removed: string[];
  note: string;
};

export type LineErrorCode =
  | 'product_unavailable'
  | 'menu_unavailable'
  | 'min'
  | 'max'
  | 'unknown_option'
  | 'option_unavailable'
  | 'repeat'
  | 'quantity'
  | 'unknown_ingredient';

export type LineError = { code: LineErrorCode; groupId?: string; missing?: number };

export type PricedLine = {
  errors: LineError[];
  unitCents: number;
  lineCents: number;
};

/** Ce qui est enregistré dans la commande (instantané, bilingue). */
export type OrderItemSnapshot = {
  product_id: string;
  product_name: Localized;
  is_menu: boolean;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
  note: string;
  selections: { group: Localized; options: { name: Localized; qty: number; price_cents: number }[] }[];
  removed: Localized[];
};
