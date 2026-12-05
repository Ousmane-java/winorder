/**
 * Registre des gabarits de site (« thèmes de structure »).
 *
 * Un GABARIT change la structure du site (couverture, navigation, cartes, fiche produit, panier, pied de page)
 * et les « tokens » (rayons, ombres, bordures, titres, mouvement). Le KIT DE MARQUE du snack (logo, palette,
 * couple de polices, couverture, ton) s'applique par-dessus, quel que soit le gabarit.
 *
 * Ce fichier ne contient AUCUN composant : il est utilisable partout (serveur, navigateur, scripts de test).
 * Les composants de chaque gabarit sont dans src/components/site/templates/<clé>/ (voir docs/DESIGN.md).
 */

export const TEMPLATE_KEYS = ['maison', 'street', 'bistro'] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

/** Gabarit utilisé quand la valeur enregistrée est vide, ancienne (« default ») ou inconnue. */
export const FALLBACK_TEMPLATE: TemplateKey = 'maison';

/** Anciennes valeurs enregistrées en base, lues comme « maison » (le gabarit « moderne » de la première version a été remplacé). */
export const LEGACY_TEMPLATES: readonly string[] = ['default', 'moderne'];

/** Polices du site (chargées dans src/lib/fonts.ts). Ajouter une police = l'ajouter ici ET dans fonts.ts. */
export const FONT_KEYS = ['sora', 'manrope', 'inter', 'dmsans', 'spacegrotesk', 'plexsans', 'fraunces', 'playfair', 'lora', 'bebas'] as const;
export type FontKey = (typeof FONT_KEYS)[number];

export const FONT_LABELS: Record<FontKey, string> = {
  sora: 'Sora',
  manrope: 'Manrope',
  inter: 'Inter',
  dmsans: 'DM Sans',
  spacegrotesk: 'Space Grotesk',
  plexsans: 'IBM Plex Sans',
  fraunces: 'Fraunces',
  playfair: 'Playfair Display',
  lora: 'Lora',
  bebas: 'Bebas Neue',
};

/** Polices à graisse unique (pas de gras) : les titres restent en graisse normale. */
export const SINGLE_WEIGHT_FONTS: readonly FontKey[] = ['bebas'];

export type FontPair = {
  key: string;
  label: string;
  /** phrase courte qui décrit l'ambiance */
  mood: string;
  heading: FontKey;
  body: FontKey;
  /** titres en capitales */
  upper: boolean;
};

/** Couples de polices TESTÉS (lisibilité, accents français, chiffres des prix). Seuls ceux-là sont acceptés à l'enregistrement. */
export const FONT_PAIRS: FontPair[] = [
  { key: 'maison', label: 'Maison', mood: 'Éditorial, titres à empattements', heading: 'fraunces', body: 'dmsans', upper: false },
  { key: 'moderne', label: 'Moderne', mood: 'Net et dynamique', heading: 'sora', body: 'dmsans', upper: false },
  { key: 'neutre', label: 'Neutre', mood: 'Sobre et très lisible', heading: 'manrope', body: 'inter', upper: false },
  { key: 'geometrique', label: 'Géométrique', mood: 'Technique et affirmé', heading: 'spacegrotesk', body: 'dmsans', upper: false },
  { key: 'chaleureux', label: 'Chaleureux', mood: 'Doux, gourmand', heading: 'fraunces', body: 'plexsans', upper: false },
  { key: 'elegant', label: 'Élégant', mood: 'Restaurant, carte soignée', heading: 'playfair', body: 'dmsans', upper: false },
  { key: 'classique', label: 'Classique', mood: 'Bistro, lisible', heading: 'lora', body: 'inter', upper: false },
  { key: 'urbain', label: 'Urbain', mood: 'Capitales, énergie de rue', heading: 'bebas', body: 'dmsans', upper: true },
];

export const DEFAULT_FONT_PAIR = FONT_PAIRS[0]!;

export function findFontPair(heading: string, body: string, upper?: boolean): FontPair | undefined {
  return FONT_PAIRS.find((p) => p.heading === heading && p.body === body && (upper === undefined || p.upper === upper));
}

/** Valeurs de style propres à un gabarit : le gabarit décide des formes, la marque décide des couleurs. */
export type TemplateTokens = {
  /** rayon des cartes (px) */
  radius: number;
  /** rayon des grandes surfaces : couverture, feuilles (px) */
  radiusLg: number;
  /** rayon des boutons (px, 999 = pilule) */
  btnRadius: number;
  borderW: number;
  shadowCard: string;
  shadowPop: string;
  headingWeight: number;
  headingTracking: string;
};

/**
 * Variantes de SECTIONS d'un gabarit (disposition, pas couleurs) :
 *  - hero : « immersive » (photo plein écran, titre centré), « poster » (titre géant aligné à gauche, bandeau bas),
 *    « split » (texte d'un côté, photo de l'autre) ;
 *  - card : « photo » (grande photo arrondie), « sticker » (bordure franche, ombre dure), « menu » (carte de restaurant : liste à pointillés).
 */
export type TemplateVariants = {
  hero: 'immersive' | 'poster' | 'split';
  card: 'photo' | 'sticker' | 'menu';
};

export type TemplateDef = {
  key: TemplateKey;
  label: string;
  tagline: string;
  /** « ready » : le gabarit est construit et peut être choisi ; « soon » : annoncé, pas encore sélectionnable */
  status: 'ready' | 'soon';
  tokens: TemplateTokens;
  variants: TemplateVariants;
  /** clés de FONT_PAIRS conseillées pour ce gabarit (la première est celle par défaut) */
  fontPairs: string[];
};

export const TEMPLATES: Record<TemplateKey, TemplateDef> = {
  maison: {
    key: 'maison',
    label: 'Maison',
    tagline: 'Le site officiel de la marque : photo plein écran, grand titre éditorial, cartes arrondies, beaucoup d’air.',
    status: 'ready',
    tokens: {
      radius: 24,
      radiusLg: 32,
      btnRadius: 999,
      borderW: 1,
      shadowCard: '0 1px 2px rgb(20 20 20 / 0.04), 0 10px 30px rgb(20 20 20 / 0.07)',
      shadowPop: '0 18px 50px rgb(20 20 20 / 0.2)',
      headingWeight: 500,
      headingTracking: '-0.02em',
    },
    variants: { hero: 'immersive', card: 'photo' },
    fontPairs: ['maison', 'elegant', 'classique', 'chaleureux', 'neutre', 'moderne'],
  },
  street: {
    key: 'street',
    label: 'Street',
    tagline: 'Lettres géantes, couleurs saturées, autocollants : l’énergie de la rue (tacos, kebab).',
    status: 'ready',
    tokens: {
      radius: 6,
      radiusLg: 10,
      btnRadius: 4,
      borderW: 2,
      shadowCard: '4px 4px 0 rgb(0 0 0 / 0.9)',
      shadowPop: '6px 6px 0 rgb(0 0 0 / 0.9)',
      headingWeight: 400,
      headingTracking: '0.02em',
    },
    variants: { hero: 'poster', card: 'sticker' },
    fontPairs: ['urbain', 'geometrique'],
  },
  bistro: {
    key: 'bistro',
    label: 'Bistro',
    tagline: 'Serif élégant, crème et bois, carte à pointillés : l’accueil chaleureux d’un restaurant.',
    status: 'ready',
    tokens: {
      radius: 10,
      radiusLg: 16,
      btnRadius: 10,
      borderW: 1,
      shadowCard: '0 1px 2px rgb(60 40 20 / 0.06)',
      shadowPop: '0 14px 40px rgb(60 40 20 / 0.2)',
      headingWeight: 600,
      headingTracking: '0',
    },
    variants: { hero: 'split', card: 'menu' },
    fontPairs: ['elegant', 'classique', 'chaleureux'],
  },
};

export function isTemplateKey(value: unknown): value is TemplateKey {
  return typeof value === 'string' && (TEMPLATE_KEYS as readonly string[]).includes(value);
}

/** Les gabarits qu'un snack peut réellement choisir aujourd'hui. */
export const SELECTABLE_TEMPLATES: TemplateKey[] = TEMPLATE_KEYS.filter((k) => TEMPLATES[k].status === 'ready');

export function isSelectableTemplate(value: unknown): boolean {
  return isTemplateKey(value) && TEMPLATES[value].status === 'ready';
}

/**
 * Gabarit à AFFICHER pour une valeur enregistrée : « default » et « moderne » (anciennes valeurs), vide, inconnue
 * ou pas encore construite → toujours « maison ». Ne lève jamais d'erreur.
 */
export function resolveTemplate(raw: unknown): TemplateKey {
  return isTemplateKey(raw) && TEMPLATES[raw].status === 'ready' ? raw : FALLBACK_TEMPLATE;
}

export function templateTokens(key: unknown): TemplateTokens {
  return TEMPLATES[resolveTemplate(key)].tokens;
}

export function templateVariants(key: unknown): TemplateVariants {
  return TEMPLATES[resolveTemplate(key)].variants;
}
