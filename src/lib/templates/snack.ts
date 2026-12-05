import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

/**
 * Modèle de carte "snack" (tacos, burgers, sandwichs, galettes, salades, boissons, desserts).
 * Il pré-remplit la structure (groupes d'options, règles, catégories, suggestions) : pour un nouveau
 * client, on ajuste les prix et les produits au lieu de tout saisir. Les prix ci-dessous sont des
 * valeurs de DÉMONSTRATION à remplacer par ceux du client.
 */

type Db = SupabaseClient<Database>;
type L = { fr: string; en: string };
const l = (fr: string, en: string = fr): L => ({ fr, en });
const c = (euros: number) => Math.round(euros * 100);

type OptionSeed = { name: L; price?: number; isDefault?: boolean; /** origine de la viande (obligation d'information) */ origin?: L };
type GroupSeed = {
  key: string;
  name: L;
  min: number;
  max: number;
  free?: number;
  repeat?: boolean;
  options: OptionSeed[];
};

const SAUCE_OPTIONS: OptionSeed[] = [
      { name: l('Fromagère', 'Cheese sauce') },
      { name: l('Blanche', 'White sauce') },
      { name: l('Andalouse') },
      { name: l('Ketchup') },
      { name: l('Mayonnaise') },
      { name: l('Algérienne', 'Algerian') },
      { name: l('Biggy Burger') },
      { name: l('Samouraï', 'Samurai') },
      { name: l('Curry') },
      { name: l('Barbecue') },
      { name: l('Harissa') },
      { name: l('Moutarde', 'Mustard') },
].map((o) => ({ ...o, price: c(0.5) })); // prix d'une sauce AU-DELÀ de celles incluses (le gérant le règle)

const GROUPS: GroupSeed[] = [
  {
    key: 'viandes',
    name: l('Viandes', 'Meats'),
    min: 1,
    max: 4,
    repeat: true,
    options: [
      { name: l('Brochette poulet', 'Chicken skewer'), origin: l('Volaille : France', 'Poultry: France') },
      { name: l('Kebab'), origin: l('Dinde et veau : France', 'Turkey and veal: France') },
      { name: l('Viande hachée', 'Minced beef'), origin: l('Bœuf : France', 'Beef: France') },
      { name: l('Tenders'), origin: l('Volaille : France', 'Poultry: France') },
      { name: l('Steak'), origin: l('Bœuf : France', 'Beef: France') },
      { name: l('Nuggets'), origin: l('Volaille : France', 'Poultry: France') },
      { name: l('Cordon bleu'), origin: l('Volaille et porc : France', 'Poultry and pork: France') },
      { name: l('Merguez'), origin: l('Agneau et bœuf : UE', 'Lamb and beef: EU') },
      { name: l('Saucisse turc', 'Turkish sausage'), origin: l('Bœuf : France', 'Beef: France') },
      { name: l('Poulet pané', 'Breaded chicken'), origin: l('Volaille : France', 'Poultry: France') },
      { name: l('Kofte'), origin: l('Bœuf : France', 'Beef: France') },
      { name: l('Galettes de pomme de terre', 'Potato patties'), origin: l('Sans viande', 'No meat') },
    ],
  },
  {
    key: 'sauces',
    name: l('Sauces'),
    // règle par défaut du groupe ; chaque produit fixe SON nombre (tacos 2 incluses, burger 1…) et son maximum
    min: 1,
    max: 3,
    free: 1,
    repeat: true,
    options: SAUCE_OPTIONS,
  },
  {
    key: 'crudites',
    name: l('Crudités', 'Veggies'),
    min: 0,
    max: 3,
    options: [
      { name: l('Salade', 'Lettuce'), isDefault: true },
      { name: l('Tomate', 'Tomato'), isDefault: true },
      { name: l('Oignon', 'Onion'), isDefault: true },
    ],
  },
  {
    key: 'extras',
    name: l('Extras'),
    min: 0,
    max: 3,
    repeat: true,
    options: [
      { name: l('Cheddar'), price: c(0.5) },
      { name: l('Fromage blanc', 'Soft white cheese'), price: c(0.5) },
      { name: l('Gruyère'), price: c(0.5) },
    ],
  },
  {
    key: 'frites',
    name: l('Frites', 'Fries'),
    min: 1,
    max: 1,
    options: [
      { name: l('Frites', 'Fries'), isDefault: true },
      { name: l('Frites oignon', 'Onion fries'), price: c(0.5) },
      { name: l('Frites cheddar', 'Cheddar fries'), price: c(1) },
    ],
  },
  {
    key: 'sauces_frites',
    name: l('Sauce des frites', 'Fries sauce'),
    // une sauce pour les frites (en menu, ou frites seules) : obligatoire et incluse, d'autres possibles au prix de l'option
    min: 1,
    max: 3,
    free: 1,
    repeat: true,
    options: SAUCE_OPTIONS,
  },
  {
    key: 'boisson',
    name: l('Boisson', 'Drink'),
    min: 1,
    max: 1,
    options: [
      { name: l('Oasis Tropical 33cl') },
      { name: l('Oasis Pomme Cassis Framboise 33cl') },
      { name: l('Coca-Cola 33cl') },
      { name: l('Eau 50cl', 'Water 50cl') },
    ],
  },
];

type LinkSeed = { group: string; menuOnly?: boolean; min?: number; max?: number; free?: number };
/** Origine de la viande des produits à viande fixe (valeurs de DÉMONSTRATION), par nom français. */
const PRODUCT_ORIGINS: Record<string, L> = {
  'Burger Kebab': l('Bœuf et dinde-veau : France', 'Beef and turkey-veal: France'),
  Hamburger: l('Bœuf : France', 'Beef: France'),
  'Big Burger': l('Bœuf : France', 'Beef: France'),
  'Triple Burger': l('Bœuf : France', 'Beef: France'),
  Chicken: l('Volaille : France', 'Poultry: France'),
  'Chicken Double': l('Volaille : France', 'Poultry: France'),
  Country: l('Bœuf : France', 'Beef: France'),
  'Country Double': l('Bœuf : France', 'Beef: France'),
  'Cordon Bleu': l('Volaille et porc : France', 'Poultry and pork: France'),
  Blueburger: l('Bœuf et volaille : France', 'Beef and poultry: France'),
  Gourmand: l('Bœuf et volaille : France', 'Beef and poultry: France'),
  Kebab: l('Dinde et veau : France', 'Turkey and veal: France'),
  'Brochette poulet': l('Volaille : France', 'Poultry: France'),
  Kofte: l('Bœuf : France', 'Beef: France'),
  'Saucisse turc': l('Bœuf : France', 'Beef: France'),
  Merguez: l('Agneau et bœuf : UE', 'Lamb and beef: EU'),
  'Galette Kebab': l('Dinde et veau : France', 'Turkey and veal: France'),
  'Galette Tenders': l('Volaille : France', 'Poultry: France'),
  'Galette Big Burger': l('Bœuf : France', 'Beef: France'),
  'Galette Mini': l('Dinde et veau : France', 'Turkey and veal: France'),
  'Salade Tenders': l('Volaille : France', 'Poultry: France'),
};

type ProductSeed = {
  cat: string;
  name: L;
  description?: L;
  price: number;
  menu?: number;
  featured?: boolean;
  ingredients?: string[]; // clés de INGREDIENTS
  links: LinkSeed[];
  allergens?: string[];
};

const INGREDIENTS: Record<string, { fr: string; en: string }> = {
  salade: { fr: 'Salade', en: 'Lettuce' },
  tomate: { fr: 'Tomate', en: 'Tomato' },
  oignon: { fr: 'Oignon', en: 'Onion' },
  cheddar: { fr: 'Cheddar', en: 'Cheddar' },
  mais: { fr: 'Maïs', en: 'Sweetcorn' },
};

const MENU_EXTRA = c(3.5);
/** Sauces : n obligatoires et incluses selon le type de produit, jusqu'à n + 2 (les suivantes au prix de la sauce). Le gérant règle tout produit par produit. */
const sauces = (n: number): LinkSeed => ({ group: 'sauces', min: n, max: n + 2, free: n });
/** En menu : le type de frites, puis la sauce des frites, puis la boisson. */
const MENU_LINKS: LinkSeed[] = [
  { group: 'frites', menuOnly: true },
  { group: 'sauces_frites', menuOnly: true },
  { group: 'boisson', menuOnly: true },
];
const BURGER_LINKS: LinkSeed[] = [sauces(1), { group: 'extras' }, ...MENU_LINKS];

const CATEGORIES: { key: string; name: L; upsell: 'none' | 'always' | 'alone_only' | 'with_main' }[] = [
  { key: 'tacos', name: l('Tacos'), upsell: 'none' },
  { key: 'burgers', name: l('Burgers'), upsell: 'none' },
  { key: 'sandwichs', name: l('Sandwichs', 'Sandwiches'), upsell: 'none' },
  { key: 'galettes', name: l('Galettes', 'Wraps'), upsell: 'none' },
  { key: 'salades', name: l('Salades', 'Salads'), upsell: 'none' },
  { key: 'frites', name: l('Frites', 'Fries'), upsell: 'alone_only' },
  { key: 'boissons', name: l('Boissons', 'Drinks'), upsell: 'alone_only' },
  { key: 'desserts', name: l('Desserts'), upsell: 'always' },
  { key: 'supplements', name: l('Suppléments', 'Extras'), upsell: 'with_main' },
];

function tacos(n: number, price: number, featured = false): ProductSeed {
  return {
    cat: 'tacos',
    name: l(`Tacos ${n} viande${n > 1 ? 's' : ''}`, `Tacos ${n} meat${n > 1 ? 's' : ''}`),
    description: l(
      `${n} viande${n > 1 ? 's' : ''} au choix, crudités et sauces. Récupère-le seul ou en menu.`,
      `${n} meat${n > 1 ? 's' : ''} of your choice, veggies and sauces. Get it alone or as a meal.`,
    ),
    price: c(price),
    menu: MENU_EXTRA,
    featured,
    links: [
      { group: 'viandes', min: n, max: n },
      sauces(2),
      { group: 'crudites' },
      { group: 'extras' },
      ...MENU_LINKS,
    ],
  };
}

function burger(fr: string, en: string, descFr: string, descEn: string, price: number, featured = false): ProductSeed {
  return {
    cat: 'burgers',
    name: l(fr, en),
    description: l(descFr, descEn),
    price: c(price),
    menu: MENU_EXTRA,
    featured,
    ingredients: ['salade', 'tomate', 'oignon', 'cheddar'],
    links: BURGER_LINKS,
  };
}

const PRODUCTS: ProductSeed[] = [
  tacos(1, 6.5),
  tacos(2, 8, true),
  tacos(3, 9.5, true),
  tacos(4, 11),

  burger('Burger Kebab', 'Kebab Burger', 'Crudités, kebab, steak, cheddar', 'Veggies, kebab, steak, cheddar', 8.5, true),
  burger('Hamburger', 'Hamburger', 'Crudités, 1 steak, cheddar', 'Veggies, 1 patty, cheddar', 6),
  burger('Big Burger', 'Big Burger', 'Crudités, 2 steaks, cheddar', 'Veggies, 2 patties, cheddar', 7.5, true),
  { ...burger('Triple Burger', 'Triple Burger', 'Crudités, 3 steaks, cheddar', 'Veggies, 3 patties, cheddar', 9), links: [sauces(2), ...BURGER_LINKS.slice(1)] },
  burger('Chicken', 'Chicken', 'Crudités, filet de poulet pané, cheddar', 'Veggies, breaded chicken fillet, cheddar', 7),
  burger('Chicken Double', 'Double Chicken', 'Crudités, 2 filets de poulet pané, cheddar', 'Veggies, 2 breaded chicken fillets, cheddar', 8.5),
  burger('Country', 'Country', 'Crudités, steak, cheddar, galette de pomme de terre', 'Veggies, patty, cheddar, potato patty', 8),
  burger('Country Double', 'Double Country', 'Crudités, 2 steaks, cheddar, galette de pomme de terre', 'Veggies, 2 patties, cheddar, potato patty', 9.5),
  burger('Cordon Bleu', 'Cordon Bleu', 'Crudités, cordon bleu, cheddar', 'Veggies, cordon bleu, cheddar', 7.5),
  burger('Blueburger', 'Blueburger', 'Crudités, cordon bleu, steak, cheddar', 'Veggies, cordon bleu, patty, cheddar', 9),
  burger('Gourmand', 'Gourmand', 'Crudités, steak, filet de poulet, cheddar', 'Veggies, patty, chicken fillet, cheddar', 9),
  burger('Végétarien', 'Vegetarian', 'Crudités, galette de pomme de terre, cheddar', 'Veggies, potato patty, cheddar', 6.5),

  {
    cat: 'sandwichs', name: l('Kebab'), description: l('Crudités, kebab dinde veau', 'Veggies, turkey & veal kebab'),
    price: c(6.5), menu: MENU_EXTRA, featured: true, ingredients: ['salade', 'tomate', 'oignon'], links: BURGER_LINKS,
  },
  {
    cat: 'sandwichs', name: l('Brochette poulet', 'Chicken skewer'), description: l('Crudités, poulet mariné', 'Veggies, marinated chicken'),
    price: c(6.5), menu: MENU_EXTRA, ingredients: ['salade', 'tomate', 'oignon'], links: BURGER_LINKS,
  },
  {
    cat: 'sandwichs', name: l('Kofte'), description: l('Crudités, viande hachée', 'Veggies, minced beef'),
    price: c(6.5), menu: MENU_EXTRA, ingredients: ['salade', 'tomate', 'oignon'], links: BURGER_LINKS,
  },
  {
    cat: 'sandwichs', name: l('Saucisse turc', 'Turkish sausage'), description: l('Crudités, saucisse turc', 'Veggies, Turkish sausage'),
    price: c(6.5), menu: MENU_EXTRA, ingredients: ['salade', 'tomate', 'oignon'], links: BURGER_LINKS,
  },
  {
    cat: 'sandwichs', name: l('Merguez'), description: l('Crudités, saucisse épicée', 'Veggies, spicy sausage'),
    price: c(6), menu: MENU_EXTRA, ingredients: ['salade', 'tomate', 'oignon'],
    links: BURGER_LINKS,
  },

  {
    cat: 'galettes', name: l('Galette Kebab', 'Kebab wrap'), description: l('Crudités, kebab dinde veau', 'Veggies, turkey & veal kebab'),
    price: c(7), menu: MENU_EXTRA, ingredients: ['salade', 'tomate', 'oignon'], links: BURGER_LINKS,
  },
  {
    cat: 'galettes', name: l('Galette Tenders', 'Tenders wrap'), description: l('Crudités, filet de poulet, cheddar', 'Veggies, chicken fillet, cheddar'),
    price: c(7.5), menu: MENU_EXTRA, ingredients: ['salade', 'tomate', 'oignon', 'cheddar'], links: BURGER_LINKS,
  },
  {
    cat: 'galettes', name: l('Galette Big Burger', 'Big Burger wrap'), description: l('Crudités, 2 steaks, cheddar', 'Veggies, 2 patties, cheddar'),
    price: c(8), menu: MENU_EXTRA, ingredients: ['salade', 'tomate', 'oignon', 'cheddar'], links: BURGER_LINKS,
  },
  {
    cat: 'galettes', name: l('Galette Mini', 'Mini wrap'), description: l('Crudités, kebab dinde veau', 'Veggies, turkey & veal kebab'),
    price: c(5), ingredients: ['salade', 'tomate', 'oignon'], links: [sauces(1), { group: 'extras' }],
  },

  {
    cat: 'salades', name: l('Salade Fromagère', 'Cheese salad'),
    description: l('Salade, tomate, maïs, fromage blanc, raclette', 'Lettuce, tomato, sweetcorn, soft white cheese, raclette'),
    price: c(8), ingredients: ['mais', 'tomate'], links: [sauces(1)],
  },
  {
    cat: 'salades', name: l('Salade Tenders', 'Tenders salad'),
    description: l('Salade, tomate, maïs, poulet pané', 'Lettuce, tomato, sweetcorn, breaded chicken'),
    price: c(8), ingredients: ['mais', 'tomate'], links: [sauces(1)],
  },

  { cat: 'frites', name: l('Frites', 'Fries'), description: l('Portion de frites', 'Portion of fries'), price: c(3), links: [{ group: 'sauces_frites' }] },
  { cat: 'frites', name: l('Frites cheddar', 'Cheddar fries'), description: l('Frites nappées de cheddar', 'Fries topped with cheddar'), price: c(4), links: [{ group: 'sauces_frites' }] },

  { cat: 'boissons', name: l('Oasis Tropical 33cl'), price: c(1.5), links: [] },
  { cat: 'boissons', name: l('Oasis Pomme Cassis Framboise 33cl'), price: c(1.5), links: [] },
  { cat: 'boissons', name: l('Oasis Tropical 50cl'), price: c(2), links: [] },
  { cat: 'boissons', name: l('Oasis Pomme Cassis Framboise 50cl'), price: c(2), links: [] },
  { cat: 'boissons', name: l('Eau 50cl', 'Water 50cl'), price: c(1), links: [] },

  { cat: 'desserts', name: l('Tarte au Daim', 'Daim tart'), price: c(3), links: [], allergens: ['gluten', 'milk', 'eggs', 'nuts'] },
  { cat: 'desserts', name: l('Tiramisu'), price: c(3), links: [], allergens: ['gluten', 'milk', 'eggs'] },

  // Suppléments : proposés après un plat, seul ou en menu (le gérant fixe les prix et peut en ajouter)
  { cat: 'supplements', name: l('Supplément cheddar', 'Extra cheddar'), price: c(0.5), links: [], allergens: ['milk'] },
  { cat: 'supplements', name: l('Supplément gruyère', 'Extra gruyère'), price: c(0.5), links: [], allergens: ['milk'] },
  { cat: 'supplements', name: l('Supplément fromage blanc', 'Extra soft white cheese'), price: c(0.5), links: [], allergens: ['milk'] },
  { cat: 'supplements', name: l('Sauce en plus', 'Extra sauce'), price: c(0.5), links: [{ group: 'sauces', min: 1, max: 1, free: 1 }] },
];

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error || res.data == null) throw new Error(`${what}: ${res.error?.message ?? 'no data'}`);
  return res.data;
}

/** Insère le modèle de carte dans un snack (qui doit être vide). */
export async function applySnackTemplate(db: Db, tenantId: string): Promise<{ products: number }> {
  // catégories
  const cats = must(
    await db
      .from('categories')
      .insert(
        CATEGORIES.map((cat, i) => ({
          tenant_id: tenantId,
          name: cat.name,
          sort_order: i,
          upsell_mode: cat.upsell,
        })),
      )
      .select('id, sort_order'),
    'categories',
  );
  const catIdByKey = new Map(CATEGORIES.map((cat, i) => [cat.key, cats.find((x) => x.sort_order === i)!.id]));

  // groupes d'options
  const groups = must(
    await db
      .from('option_groups')
      .insert(
        GROUPS.map((g, i) => ({
          tenant_id: tenantId,
          name: g.name,
          min_select: g.min,
          max_select: g.max,
          free_count: g.free ?? 0,
          allow_repeat: g.repeat ?? false,
          sort_order: i,
        })),
      )
      .select('id, sort_order'),
    'option_groups',
  );
  const groupIdByKey = new Map(GROUPS.map((g, i) => [g.key, groups.find((x) => x.sort_order === i)!.id]));

  const optionRows = GROUPS.flatMap((g) =>
    g.options.map((o, i) => ({
      tenant_id: tenantId,
      group_id: groupIdByKey.get(g.key)!,
      name: o.name,
      price_cents: o.price ?? 0,
      is_default: o.isDefault ?? false,
      origin: o.origin ?? {},
      sort_order: i,
    })),
  );
  must(await db.from('options').insert(optionRows).select('id'), 'options');

  // produits
  const perCat = new Map<string, number>();
  const productRows = PRODUCTS.map((p) => {
    const order = perCat.get(p.cat) ?? 0;
    perCat.set(p.cat, order + 1);
    return {
      tenant_id: tenantId,
      category_id: catIdByKey.get(p.cat)!,
      name: p.name,
      description: p.description ?? {},
      ingredients: (p.ingredients ?? []).map((key) => ({ key, ...INGREDIENTS[key]! })),
      price_cents: p.price,
      menu_extra_cents: p.menu ?? null,
      allergens: p.allergens ?? [],
      origin: PRODUCT_ORIGINS[p.name.fr] ?? {},
      is_featured: p.featured ?? false,
      sort_order: order,
    };
  });
  const products = must(await db.from('products').insert(productRows).select('id, name'), 'products');

  const linkRows = PRODUCTS.flatMap((p, idx) => {
    const created = products.find((row) => (row.name as L).fr === p.name.fr && (row.name as L).en === p.name.en);
    const productId = created?.id ?? products[idx]!.id;
    return p.links.map((link, i) => ({
      product_id: productId,
      group_id: groupIdByKey.get(link.group)!,
      tenant_id: tenantId,
      sort_order: i,
      menu_only: link.menuOnly ?? false,
      min_select: link.min ?? null,
      max_select: link.max ?? null,
      free_count: link.free ?? null,
    }));
  });
  if (linkRows.length) must(await db.from('product_option_groups').insert(linkRows).select('product_id'), 'links');

  return { products: products.length };
}
