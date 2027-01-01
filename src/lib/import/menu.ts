import { getDict } from '@/i18n/dictionaries';
import { slugify } from '@/lib/utils';
import { csvCell, isFormulaLike, parseCsv } from './csv';

/**
 * Import de la carte d'un snack depuis un fichier tableur.
 *
 * UN SEUL fichier, trois sortes de lignes (colonne `type`) :
 *   groupe  → un choix réutilisable (« Sauces ») et ses règles : min, max, inclus, repetition
 *   option  → une option d'un groupe (« Blanche », colonne `groupe`) avec son prix
 *   produit → un produit de la carte ; la colonne `choix` lui relie des groupes :  Sauces(min=2,max=4,inclus=2) | Frites(menu=oui)
 * L'ordre des lignes n'a pas d'importance. Une ligne qui commence par # est un commentaire.
 *
 * Aucun accès base ici : fonctions pures, validées ligne par ligne, avec des messages clairs en français.
 */

type Localized = { fr: string; en?: string };
export type UpsellMode = 'none' | 'always' | 'alone_only' | 'with_main';

export type ImportCategory = { key: string; name: Localized; upsell_mode: UpsellMode };
export type ImportOption = { name: Localized; price_cents: number; is_default: boolean; is_available: boolean };
export type ImportGroup = { key: string; name: Localized; min: number; max: number; free: number; repeat: boolean; options: ImportOption[] };
export type ImportLink = { group_key: string; menu_only: boolean; min: number | null; max: number | null; free: number | null; repeat: boolean | null };
export type ImportProduct = {
  category_key: string;
  name: Localized;
  description: Localized | Record<string, never>;
  price_cents: number;
  menu_extra_cents: number | null;
  allergens: string[];
  allergens_declared: boolean;
  origin: Localized | Record<string, never>;
  is_available: boolean;
  is_featured: boolean;
  ingredients: { key: string; fr: string; en?: string }[];
  links: ImportLink[];
};
export type ImportMenu = { categories: ImportCategory[]; groups: ImportGroup[]; products: ImportProduct[] };

export type ImportIssue = { level: 'error' | 'warning'; line: number | null; column?: string; message: string };

export type ImportSummary = {
  categories: number;
  products: number;
  groups: number;
  options: number;
  links: number;
  reusedCategories: string[];
  reusedGroups: string[];
  byCategory: { name: string; products: number }[];
  sample: { category: string; name: string; priceCents: number; choices: number }[];
};

export type MenuParse = { ok: boolean; issues: ImportIssue[]; menu: ImportMenu; summary: ImportSummary; delimiter: ';' | ',' | '\t' | null };

/** Noms déjà présents chez le snack (pour réutiliser plutôt que dupliquer). Déjà mis en minuscules sans accents. */
export type ExistingNames = { categories: string[]; groups: string[] };

export const LIMITS = { products: 400, categories: 40, groups: 60, optionsPerGroup: 60, linksPerProduct: 12, ingredients: 12 } as const;

/* ------------------------------------------------------------------ utilitaires de lecture */

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const headerKey = (s: string) => norm(s).replace(/ /g, '_');
/** Comparaison de noms : ignore la casse, les accents et la ponctuation. */
export const nameKey = (s: string) => norm(s);

const ALIASES: Record<string, string[]> = {
  type: ['type'],
  categorie: ['categorie', 'category', 'rayon'],
  categorie_en: ['categorie_en', 'category_en'],
  suggestion: ['suggestion', 'suggerer'],
  nom: ['nom', 'produit', 'name', 'libelle'],
  nom_en: ['nom_en', 'produit_en', 'name_en'],
  description_fr: ['description_fr', 'description'],
  description_en: ['description_en'],
  prix: ['prix', 'prix_eur', 'price', 'tarif'],
  supplement_menu: ['supplement_menu', 'supplement', 'prix_menu'],
  allergenes: ['allergenes', 'allergene', 'allergens'],
  origine: ['origine', 'origine_fr', 'origin'],
  origine_en: ['origine_en', 'origin_en'],
  disponible: ['disponible', 'dispo', 'available'],
  vedette: ['vedette', 'populaire', 'featured'],
  ingredients_retirables: ['ingredients_retirables', 'ingredients'],
  choix: ['choix', 'groupes'],
  groupe: ['groupe', 'group'],
  min: ['min', 'minimum'],
  max: ['max', 'maximum'],
  inclus: ['inclus', 'offerts', 'gratuits', 'free'],
  repetition: ['repetition', 'repeter', 'repeat'],
  defaut: ['defaut', 'default'],
};
const ALIAS_TO_COLUMN = new Map<string, string>();
for (const [col, names] of Object.entries(ALIASES)) for (const n of names) ALIAS_TO_COLUMN.set(n, col);

/** Libellé affiché dans les messages pour chaque colonne. */
const COLUMN_LABEL: Record<string, string> = {
  type: 'type', categorie: 'catégorie', categorie_en: 'catégorie (anglais)', suggestion: 'suggestion', nom: 'nom', nom_en: 'nom (anglais)',
  description_fr: 'description', description_en: 'description (anglais)', prix: 'prix', supplement_menu: 'supplément menu', allergenes: 'allergènes',
  origine: 'origine', origine_en: 'origine (anglais)', disponible: 'disponible', vedette: 'vedette', ingredients_retirables: 'ingrédients retirables',
  choix: 'choix', groupe: 'groupe', min: 'min', max: 'max', inclus: 'inclus', repetition: 'répétition', defaut: 'par défaut',
};

const ALLERGEN_LOOKUP = (() => {
  const fr = getDict('fr').allergens;
  const en = getDict('en').allergens;
  const map = new Map<string, string>();
  for (const code of Object.keys(fr)) {
    for (const label of [code, fr[code] ?? '', en[code] ?? '']) if (label) map.set(norm(label), code);
  }
  return map;
})();
export const ALLERGEN_CODES = Object.keys(getDict('fr').allergens);

const SUGGESTION: Record<string, UpsellMode> = {
  none: 'none', jamais: 'none', non: 'none',
  always: 'always', toujours: 'always',
  alone_only: 'alone_only', seul: 'alone_only', 'si seul': 'alone_only', 'produit seul': 'alone_only',
  with_main: 'with_main', plat: 'with_main', 'apres un plat': 'with_main',
};

/* ------------------------------------------------------------------ analyse */

type Row = { line: number; get: (col: string) => string; has: (col: string) => boolean };

const emptySummary = (): ImportSummary => ({ categories: 0, products: 0, groups: 0, options: 0, links: 0, reusedCategories: [], reusedGroups: [], byCategory: [], sample: [] });
const emptyMenu = (): ImportMenu => ({ categories: [], groups: [], products: [] });

export function parseMenuCsv(text: string, existing: ExistingNames = { categories: [], groups: [] }): MenuParse {
  const issues: ImportIssue[] = [];
  const err = (line: number | null, message: string, column?: string) => issues.push({ level: 'error', line, message, ...(column ? { column } : {}) });
  const warn = (line: number | null, message: string, column?: string) => issues.push({ level: 'warning', line, message, ...(column ? { column } : {}) });
  const failed = (delimiter: MenuParse['delimiter'] = null): MenuParse => ({ ok: false, issues, menu: emptyMenu(), summary: emptySummary(), delimiter });

  const csv = parseCsv(text);
  if (!csv.ok) {
    err(null, csv.error);
    return failed();
  }
  const { rows: raw, lines, delimiter } = csv.table;

  // en-tête : la première ligne qui n'est pas un commentaire
  let headerIndex = 0;
  while (headerIndex < raw.length && raw[headerIndex]![0]!.trim().startsWith('#')) headerIndex++;
  const headerRow = raw[headerIndex];
  if (!headerRow) {
    err(null, 'Le fichier ne contient pas de ligne d’en-tête.');
    return failed(delimiter);
  }
  const columnIndex = new Map<string, number>();
  headerRow.forEach((h, i) => {
    const key = headerKey(h);
    if (!key) return;
    const col = ALIAS_TO_COLUMN.get(key);
    if (!col) return warn(lines[headerIndex]!, `Colonne « ${h.trim()} » inconnue : elle est ignorée.`);
    if (columnIndex.has(col)) return warn(lines[headerIndex]!, `Colonne « ${h.trim()} » en double : seule la première est lue.`);
    columnIndex.set(col, i);
  });
  for (const required of ['type', 'nom']) {
    if (!columnIndex.has(required)) err(lines[headerIndex]!, `Colonne obligatoire absente : « ${COLUMN_LABEL[required]} ». Téléchargez le modèle de fichier pour voir les colonnes attendues.`);
  }
  if (issues.some((i) => i.level === 'error')) return failed(delimiter);

  const toRow = (cells: string[], line: number): Row => ({
    line,
    has: (col) => columnIndex.has(col),
    get: (col) => {
      const i = columnIndex.get(col);
      return i === undefined ? '' : (cells[i] ?? '').trim();
    },
  });

  /* ---- lecteurs de cellules (chacun signale ses erreurs avec la ligne et la colonne) ---- */
  const text_ = (row: Row, col: string, max: number, required = false): string => {
    const v = row.get(col);
    if (!v) {
      if (required) err(row.line, 'Valeur obligatoire manquante.', COLUMN_LABEL[col]);
      return '';
    }
    if (isFormulaLike(v)) {
      err(row.line, 'Ce texte commence par = + - ou @ : c’est interdit (risque de formule dans un tableur). Retirez ce premier caractère.', COLUMN_LABEL[col]);
      return '';
    }
    if (v.length > max) {
      err(row.line, `Texte trop long (${v.length} caractères, ${max} au maximum).`, COLUMN_LABEL[col]);
      return v.slice(0, max);
    }
    return v;
  };
  const bool = (row: Row, col: string, fallback: boolean): boolean => {
    const v = norm(row.get(col));
    if (!v) return fallback;
    if (['oui', 'o', 'yes', 'y', 'true', 'vrai', '1', 'x'].includes(v)) return true;
    if (['non', 'n', 'no', 'false', 'faux', '0'].includes(v)) return false;
    err(row.line, `Répondez par « oui » ou « non » (reçu : « ${row.get(col)} »).`, COLUMN_LABEL[col]);
    return fallback;
  };
  const cents = (row: Row, col: string, opts: { required: boolean }): number | null => {
    const v = row.get(col).replace(/[€\s ]/g, '');
    if (!v) {
      if (opts.required) err(row.line, 'Prix obligatoire manquant.', COLUMN_LABEL[col]);
      return null;
    }
    if (!/^\d{1,4}([.,]\d{1,2})?$/.test(v)) {
      err(row.line, `Prix invalide : « ${row.get(col)} ». Exemples valides : 6,50 — 8 — 3.5 (jamais négatif, 9 999 € au maximum).`, COLUMN_LABEL[col]);
      return null;
    }
    return Math.round(parseFloat(v.replace(',', '.')) * 100);
  };
  const int = (row: Row, col: string, bounds: { min: number; max: number }): number | null => {
    const v = row.get(col);
    if (!v) return null;
    if (!/^\d{1,3}$/.test(v) || Number(v) < bounds.min || Number(v) > bounds.max) {
      err(row.line, `Nombre entier attendu entre ${bounds.min} et ${bounds.max} (reçu : « ${v} »).`, COLUMN_LABEL[col]);
      return null;
    }
    return Number(v);
  };
  const localized = (fr: string, en: string): Localized => ({ fr, ...(en ? { en } : {}) });

  /* ---- première passe : on lit chaque ligne selon son type ---- */
  const categories = new Map<string, ImportCategory>();
  const groups = new Map<string, ImportGroup>();
  type PendingOption = { row: Row; groupName: string; option: ImportOption };
  type PendingProduct = { row: Row; product: ImportProduct; choix: string };
  const pendingOptions: PendingOption[] = [];
  const pendingProducts: PendingProduct[] = [];
  const productKeys = new Set<string>();

  for (let r = headerIndex + 1; r < raw.length; r++) {
    const cells = raw[r]!;
    if (cells[0]!.trim().startsWith('#')) continue;
    const row = toRow(cells, lines[r]!);
    const kind = norm(row.get('type'));

    if (['groupe', 'group'].includes(kind)) {
      const name = text_(row, 'nom', 80, true);
      const nameEn = text_(row, 'nom_en', 80);
      const min = int(row, 'min', { min: 0, max: 20 }) ?? 0;
      const max = int(row, 'max', { min: 1, max: 20 }) ?? 1;
      const free = int(row, 'inclus', { min: 0, max: 20 }) ?? 0;
      const repeat = bool(row, 'repetition', false);
      if (!name) continue;
      if (min > max) err(row.line, `Le minimum (${min}) dépasse le maximum (${max}).`, COLUMN_LABEL.min);
      if (free > max) warn(row.line, `« inclus » (${free}) dépasse le maximum (${max}) : il sera ramené au maximum.`, COLUMN_LABEL.inclus);
      const key = nameKey(name);
      if (groups.has(key)) {
        err(row.line, `Le groupe « ${name} » est déjà défini plus haut dans le fichier.`, COLUMN_LABEL.nom);
        continue;
      }
      groups.set(key, { key, name: localized(name, nameEn), min, max, free: Math.min(free, max), repeat, options: [] });
    } else if (kind === 'option') {
      const groupName = text_(row, 'groupe', 80, true);
      const name = text_(row, 'nom', 80, true);
      const nameEn = text_(row, 'nom_en', 80);
      const price = cents(row, 'prix', { required: false }) ?? 0;
      const isDefault = bool(row, 'defaut', false);
      const available = bool(row, 'disponible', true);
      if (!groupName || !name) continue;
      pendingOptions.push({ row, groupName, option: { name: localized(name, nameEn), price_cents: price, is_default: isDefault, is_available: available } });
    } else if (['produit', 'product'].includes(kind)) {
      const categoryName = text_(row, 'categorie', 80, true);
      const categoryEn = text_(row, 'categorie_en', 80);
      const name = text_(row, 'nom', 80, true);
      const nameEn = text_(row, 'nom_en', 80);
      const descFr = text_(row, 'description_fr', 300);
      const descEn = text_(row, 'description_en', 300);
      const price = cents(row, 'prix', { required: true });
      const menuExtra = cents(row, 'supplement_menu', { required: false });
      const originFr = text_(row, 'origine', 120);
      const originEn = text_(row, 'origine_en', 120);
      const available = bool(row, 'disponible', true);
      const featured = bool(row, 'vedette', false);
      const choix = text_(row, 'choix', 600);
      if (!categoryName || !name || price === null) continue;

      // catégorie
      const catKey = nameKey(categoryName);
      let category = categories.get(catKey);
      if (!category) {
        const sug = norm(row.get('suggestion'));
        let upsell: UpsellMode = 'none';
        if (sug) {
          const mode = SUGGESTION[sug];
          if (!mode) err(row.line, `Suggestion inconnue : « ${row.get('suggestion')} ». Valeurs possibles : jamais, toujours, seul, plat.`, COLUMN_LABEL.suggestion);
          else upsell = mode;
        }
        category = { key: catKey, name: localized(categoryName, categoryEn), upsell_mode: upsell };
        categories.set(catKey, category);
      } else if (categoryEn && !category.name.en) {
        category.name.en = categoryEn;
      }

      // allergènes
      const allergens: string[] = [];
      // « aucun » : le snack déclare qu'il n'y en a pas ; une case vide veut dire « non renseigné »
      let declaredNone = false;
      for (const token of row.get('allergenes').split(/[,|/;]/)) {
        const t = token.trim();
        if (!t) continue;
        if (['aucun', 'none'].includes(norm(t))) {
          declaredNone = true;
          continue;
        }
        const code = ALLERGEN_LOOKUP.get(norm(t));
        if (!code) err(row.line, `Allergène inconnu : « ${t} ». Valeurs possibles : ${ALLERGEN_CODES.map((c) => getDict('fr').allergens[c]).join(', ')}.`, COLUMN_LABEL.allergenes);
        else if (!allergens.includes(code)) allergens.push(code);
      }

      if (declaredNone && allergens.length > 0) err(row.line, '« aucun » ne peut pas être accompagné d’un allergène.', COLUMN_LABEL.allergenes);

      // ingrédients retirables : « Oignon:Onion | Salade »
      const ingredients: ImportProduct['ingredients'] = [];
      const ingText = row.get('ingredients_retirables');
      if (ingText) {
        if (isFormulaLike(ingText)) err(row.line, 'Ce texte commence par = + - ou @ : c’est interdit.', COLUMN_LABEL.ingredients_retirables);
        for (const part of ingText.split(/[|,]/)) {
          const [fr = '', en = ''] = part.split(':').map((s) => s.trim());
          if (!fr) continue;
          if (fr.length > 40 || en.length > 40) {
            err(row.line, `Ingrédient trop long : « ${fr} » (40 caractères maximum).`, COLUMN_LABEL.ingredients_retirables);
            continue;
          }
          const key = slugify(fr);
          if (!key) continue;
          if (ingredients.some((i) => i.key === key)) {
            warn(row.line, `Ingrédient « ${fr} » en double : ignoré.`, COLUMN_LABEL.ingredients_retirables);
            continue;
          }
          ingredients.push({ key, fr, ...(en ? { en } : {}) });
        }
        if (ingredients.length > LIMITS.ingredients) err(row.line, `Trop d’ingrédients retirables (${LIMITS.ingredients} au maximum).`, COLUMN_LABEL.ingredients_retirables);
      }

      const productKey = `${catKey}::${nameKey(name)}`;
      if (productKeys.has(productKey)) {
        err(row.line, `Le produit « ${name} » existe déjà dans la catégorie « ${categoryName} ».`, COLUMN_LABEL.nom);
        continue;
      }
      productKeys.add(productKey);
      if (price === 0) warn(row.line, `« ${name} » est à 0 € : un restaurant ne peut pas être mis en ligne avec un produit à 0 €.`, COLUMN_LABEL.prix);

      pendingProducts.push({
        row,
        choix,
        product: {
          category_key: catKey,
          name: localized(name, nameEn),
          description: descFr || descEn ? localized(descFr, descEn) : {},
          price_cents: price,
          menu_extra_cents: menuExtra,
          allergens,
          allergens_declared: declaredNone || allergens.length > 0,
          origin: originFr || originEn ? localized(originFr, originEn) : {},
          is_available: available,
          is_featured: featured,
          ingredients,
          links: [],
        },
      });
    } else {
      err(row.line, kind ? `Type de ligne inconnu : « ${row.get('type')} ». Valeurs possibles : produit, groupe, option.` : 'Type de ligne manquant : écrivez « produit », « groupe » ou « option ».', COLUMN_LABEL.type);
    }
  }

  /* ---- deuxième passe : options → groupes, choix → groupes ---- */
  for (const p of pendingOptions) {
    const group = groups.get(nameKey(p.groupName));
    if (!group) {
      err(p.row.line, `Le groupe « ${p.groupName} » n’est défini nulle part : ajoutez une ligne de type « groupe ».`, COLUMN_LABEL.groupe);
      continue;
    }
    if (group.options.some((o) => nameKey(o.name.fr) === nameKey(p.option.name.fr))) {
      err(p.row.line, `L’option « ${p.option.name.fr} » existe déjà dans le groupe « ${p.groupName} ».`, COLUMN_LABEL.nom);
      continue;
    }
    if (group.options.length >= LIMITS.optionsPerGroup) {
      err(p.row.line, `Le groupe « ${p.groupName} » dépasse ${LIMITS.optionsPerGroup} options.`, COLUMN_LABEL.nom);
      continue;
    }
    group.options.push(p.option);
  }
  const dbGroups = new Set(existing.groups);
  for (const g of groups.values()) {
    if (g.options.length === 0 && !dbGroups.has(g.key)) err(null, `Le groupe « ${g.name.fr} » n’a aucune option : ajoutez des lignes de type « option ».`);
  }

  const usedGroups = new Set<string>();
  for (const p of pendingProducts) {
    if (!p.choix) continue;
    const seen = new Set<string>();
    for (const part of p.choix.split('|')) {
      const item = part.trim();
      if (!item) continue;
      const m = /^([^()]+?)\s*(?:\(([^)]*)\))?$/.exec(item);
      if (!m) {
        err(p.row.line, `Choix illisible : « ${item} ». Écrivez par exemple : Sauces(min=2,max=4,inclus=2) | Frites(menu=oui)`, COLUMN_LABEL.choix);
        continue;
      }
      const groupName = m[1]!.trim();
      const key = nameKey(groupName);
      const inFile = groups.get(key);
      if (!inFile && !dbGroups.has(key)) {
        err(p.row.line, `Le groupe « ${groupName} » du choix n’existe pas (ni dans le fichier, ni chez ce restaurant).`, COLUMN_LABEL.choix);
        continue;
      }
      if (seen.has(key)) {
        err(p.row.line, `Le groupe « ${groupName} » est relié deux fois à ce produit.`, COLUMN_LABEL.choix);
        continue;
      }
      seen.add(key);
      usedGroups.add(key);

      const link: ImportLink = { group_key: key, menu_only: false, min: null, max: null, free: null, repeat: null };
      for (const param of (m[2] ?? '').split(',')) {
        const kv = param.trim();
        if (!kv) continue;
        const [k = '', v = ''] = kv.split('=').map((s) => s.trim());
        const name = norm(k);
        const num = (lo: number, hi: number): number | null => {
          if (!/^\d{1,3}$/.test(v) || Number(v) < lo || Number(v) > hi) {
            err(p.row.line, `Dans « ${groupName} », ${name} doit être un entier entre ${lo} et ${hi} (reçu : « ${v} »).`, COLUMN_LABEL.choix);
            return null;
          }
          return Number(v);
        };
        const yes = (): boolean | null => {
          const t = norm(v);
          if (['oui', 'o', 'yes', 'true', 'vrai', '1'].includes(t)) return true;
          if (['non', 'n', 'no', 'false', 'faux', '0'].includes(t)) return false;
          err(p.row.line, `Dans « ${groupName} », ${name} se règle par « oui » ou « non » (reçu : « ${v} »).`, COLUMN_LABEL.choix);
          return null;
        };
        if (name === 'min' || name === 'minimum') link.min = num(0, 20);
        else if (name === 'max' || name === 'maximum') link.max = num(1, 20);
        else if (['inclus', 'offerts', 'gratuits', 'free'].includes(name)) link.free = num(0, 20);
        else if (['repetition', 'repeter', 'repeat'].includes(name)) link.repeat = yes();
        else if (name === 'menu' || name === 'menu seulement') link.menu_only = yes() ?? false;
        else err(p.row.line, `Réglage inconnu « ${k} » dans « ${groupName} ». Réglages possibles : min, max, inclus, repetition, menu.`, COLUMN_LABEL.choix);
      }
      if (link.min !== null && link.max !== null && link.min > link.max) err(p.row.line, `Dans « ${groupName} », le minimum (${link.min}) dépasse le maximum (${link.max}).`, COLUMN_LABEL.choix);
      if (link.menu_only && p.product.menu_extra_cents === null) warn(p.row.line, `« ${p.product.name.fr} » : le choix « ${groupName} » est réservé au menu mais le produit n’a pas de supplément menu.`, COLUMN_LABEL.choix);
      p.product.links.push(link);
    }
    if (p.product.links.length > LIMITS.linksPerProduct) err(p.row.line, `Trop de choix reliés à ce produit (${LIMITS.linksPerProduct} au maximum).`, COLUMN_LABEL.choix);
  }
  for (const g of groups.values()) if (!usedGroups.has(g.key)) warn(null, `Le groupe « ${g.name.fr} » n’est relié à aucun produit.`);

  /* ---- limites globales ---- */
  if (pendingProducts.length === 0) err(null, 'Le fichier ne contient aucun produit.');
  if (pendingProducts.length > LIMITS.products) err(null, `Trop de produits (${LIMITS.products} au maximum par import).`);
  if (categories.size > LIMITS.categories) err(null, `Trop de catégories (${LIMITS.categories} au maximum).`);
  if (groups.size > LIMITS.groups) err(null, `Trop de groupes de choix (${LIMITS.groups} au maximum).`);

  const menu: ImportMenu = { categories: [...categories.values()], groups: [...groups.values()], products: pendingProducts.map((p) => p.product) };
  const existingCategories = new Set(existing.categories);
  const summary: ImportSummary = {
    categories: menu.categories.length,
    products: menu.products.length,
    groups: menu.groups.length,
    options: menu.groups.reduce((n, g) => n + g.options.length, 0),
    links: menu.products.reduce((n, p) => n + p.links.length, 0),
    reusedCategories: menu.categories.filter((c) => existingCategories.has(c.key)).map((c) => c.name.fr),
    reusedGroups: menu.groups.filter((g) => dbGroups.has(g.key)).map((g) => g.name.fr),
    byCategory: menu.categories.map((c) => ({ name: c.name.fr, products: menu.products.filter((p) => p.category_key === c.key).length })),
    sample: menu.products.slice(0, 12).map((p) => ({ category: menu.categories.find((c) => c.key === p.category_key)?.name.fr ?? '', name: p.name.fr, priceCents: p.price_cents, choices: p.links.length })),
  };
  for (const name of summary.reusedCategories) warn(null, `La catégorie « ${name} » existe déjà chez ce restaurant : les produits y seront ajoutés.`);
  for (const name of summary.reusedGroups) warn(null, `Le groupe « ${name} » existe déjà chez ce restaurant : il est réutilisé tel quel (ses options existantes ne changent pas).`);

  // tri : erreurs d'abord, puis par ligne
  issues.sort((a, b) => (a.level === b.level ? (a.line ?? 0) - (b.line ?? 0) : a.level === 'error' ? -1 : 1));
  return { ok: !issues.some((i) => i.level === 'error'), issues, menu, summary, delimiter };
}

/* ------------------------------------------------------------------ modèle de fichier à télécharger */

export const TEMPLATE_COLUMNS = [
  'type', 'categorie', 'categorie_en', 'suggestion', 'nom', 'nom_en', 'description_fr', 'description_en', 'prix', 'supplement_menu',
  'allergenes', 'origine', 'origine_en', 'disponible', 'vedette', 'ingredients_retirables', 'choix', 'groupe', 'min', 'max', 'inclus', 'repetition', 'defaut',
] as const;

/**
 * Fichier d'exemple (séparateur « ; », ouvert directement par Excel français). Il doit lui-même passer la validation :
 * c'est vérifié par les tests.
 */
export function buildMenuTemplateCsv(): string {
  const col = (values: Partial<Record<(typeof TEMPLATE_COLUMNS)[number], string>>) => TEMPLATE_COLUMNS.map((c) => csvCell(values[c] ?? ';'.slice(1))).join(';');
  const comment = (t: string) => csvCell(`# ${t}`) + ';'.repeat(TEMPLATE_COLUMNS.length - 1);
  const lines = [
    comment('MODÈLE DE CARTE WINORDER. Une ligne qui commence par # est un commentaire (vous pouvez les supprimer).'),
    comment('type = produit, groupe ou option. L’ordre des lignes n’a pas d’importance.'),
    comment('groupe : un choix réutilisable (min = nombre obligatoire, max = maximum, inclus = nombre compris dans le prix, repetition = oui si on peut reprendre la même option).'),
    comment('option : une option d’un groupe (colonne groupe) avec son prix : prix de l’option AU-DELÀ des choix inclus.'),
    comment('produit : colonne choix = groupes reliés, ex. Sauces(min=2,max=4,inclus=2) | Frites(menu=oui). Allergènes : gluten, lait, œufs… séparés par des virgules. « aucun » = aucun des 14 ; case vide = non renseigné.'),
    comment('Prix : 6,50 ou 6.5 (en euros). Disponible, vedette, defaut, repetition : oui ou non. Ne commence jamais un texte par = + - ou @.'),
    TEMPLATE_COLUMNS.join(';'),
    col({ type: 'groupe', nom: 'Sauces', nom_en: 'Sauces', min: '1', max: '3', inclus: '1', repetition: 'oui' }),
    col({ type: 'option', groupe: 'Sauces', nom: 'Blanche', nom_en: 'White sauce', prix: '0,50' }),
    col({ type: 'option', groupe: 'Sauces', nom: 'Harissa', prix: '0,50' }),
    col({ type: 'option', groupe: 'Sauces', nom: 'Ketchup', prix: '0,50' }),
    col({ type: 'groupe', nom: 'Boisson', nom_en: 'Drink', min: '1', max: '1' }),
    col({ type: 'option', groupe: 'Boisson', nom: 'Coca-Cola 33cl' }),
    col({ type: 'option', groupe: 'Boisson', nom: 'Eau 50cl', nom_en: 'Water 50cl' }),
    col({
      type: 'produit', categorie: 'Burgers', categorie_en: 'Burgers', suggestion: 'jamais', nom: 'Hamburger', nom_en: 'Hamburger',
      description_fr: 'Crudités, 1 steak, cheddar', description_en: 'Veggies, 1 patty, cheddar', prix: '6', supplement_menu: '3,50',
      allergenes: 'gluten, lait', origine: 'Bœuf : né, élevé et abattu en France', disponible: 'oui', vedette: 'oui',
      ingredients_retirables: 'Salade:Lettuce | Tomate:Tomato | Oignon:Onion', choix: 'Sauces(min=1,max=3,inclus=1) | Boisson(menu=oui)',
    }),
    col({
      type: 'produit', categorie: 'Desserts', suggestion: 'toujours', nom: 'Tiramisu', description_fr: 'Fait maison', prix: '3', allergenes: 'gluten, lait, oeufs',
    }),
    col({ type: 'produit', categorie: 'Boissons', suggestion: 'seul', nom: 'Eau 50cl', nom_en: 'Water 50cl', prix: '1' }),
  ];
  return '﻿' + lines.join('\r\n') + '\r\n';
}
