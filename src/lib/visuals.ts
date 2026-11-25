import type { Localized } from '@/i18n/config';

/**
 * Illustration de secours quand un élément n'a pas (encore) de vraie photo.
 * `kind` = le dessin, `tone` = sa couleur principale (sauce, boisson, viande…), `n` = variante (nombre de steaks…).
 * Elle est déduite du nom et du groupe, ou forcée dans l'admin (colonne `visual`, ex. « sauce:#D62828 »).
 */
export type VisualKind =
  | 'tacos'
  | 'burger'
  | 'sandwich'
  | 'wrap'
  | 'salad'
  | 'fries'
  | 'drink'
  | 'dessert'
  | 'meat'
  | 'sauce'
  | 'veg'
  | 'cheese'
  | 'plate';

export type Visual = { kind: VisualKind; tone: string; variant?: string; n?: number };

export const VISUAL_KINDS: VisualKind[] = [
  'tacos', 'burger', 'sandwich', 'wrap', 'salad', 'fries', 'drink', 'dessert', 'meat', 'sauce', 'veg', 'cheese', 'plate',
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();

const has = (text: string, ...words: string[]) => words.some((w) => text.includes(w));

function hashTone(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 62% 52%)`;
}

const SAUCE_TONES: [string[], string][] = [
  [['fromagere', 'fromage', 'cheese'], '#F2C230'],
  [['blanche', 'white', 'ail', 'garlic'], '#F3EBD6'],
  [['andalouse'], '#E7A15A'],
  [['ketchup'], '#D32F2F'],
  [['mayo'], '#F6E7B4'],
  [['algerienne', 'algerian'], '#E0783A'],
  [['biggy'], '#EDAE72'],
  [['samourai', 'samurai'], '#C62F2F'],
  [['curry'], '#E3B21C'],
  [['barbecue', 'bbq'], '#6B3A1E'],
  [['harissa'], '#B3261E'],
  [['moutarde', 'mustard'], '#D8A310'],
  [['pesto'], '#5E8B3A'],
  [['burger'], '#E39A5B'],
];

const DRINK_TONES: [string[], string][] = [
  [['tropical'], '#F59E0B'],
  [['pomme', 'cassis', 'framboise', 'berry'], '#8E3BA8'],
  [['coca', 'cola'], '#C62828'],
  [['orange', 'fanta'], '#F57C00'],
  [['citron', 'lemon', 'sprite', 'limonade'], '#9CCC3C'],
  [['the', 'tea', 'ice tea', 'lipton'], '#D9822B'],
  [['eau', 'water', 'evian', 'vittel'], '#3B9AE1'],
  [['jus', 'juice'], '#F2A33A'],
  [['cafe', 'coffee'], '#6B4226'],
  [['milkshake', 'shake'], '#F18CB4'],
];

function pick(table: [string[], string][], text: string, fallback: string): string {
  for (const [words, tone] of table) if (has(text, ...words)) return tone;
  return fallback;
}

/** « kind », « kind:tone », « kind:tone:variant » → Visual (valeur saisie dans l'admin). */
export function parseVisual(raw: string | null | undefined): Visual | null {
  if (!raw) return null;
  const [kind, tone, variant] = raw.split(':');
  if (!kind || !VISUAL_KINDS.includes(kind as VisualKind)) return null;
  return { kind: kind as VisualKind, tone: tone && /^#[0-9a-f]{3,8}$/i.test(tone) ? tone : '#C9A06A', variant: variant || undefined };
}

type Ctx = {
  name: Localized;
  /** produit | option | catégorie */
  of: 'product' | 'option' | 'category';
  /** nom du groupe (option) ou de la catégorie (produit) */
  parent?: Localized;
  explicit?: string | null;
};

export function resolveVisual({ name, of, parent, explicit }: Ctx): Visual {
  const forced = parseVisual(explicit);
  if (forced) return forced;

  const n = norm(name.fr);
  const p = norm(parent?.fr ?? '');

  if (of === 'option') {
    if (has(p, 'viande', 'meat')) {
      if (has(n, 'merguez', 'saucisse')) return { kind: 'meat', variant: 'sausage', tone: has(n, 'turc') ? '#8F3B2C' : '#B23A2A' };
      if (has(n, 'cordon')) return { kind: 'meat', variant: 'cordon', tone: '#D9A24E' };
      if (has(n, 'nugget', 'tender', 'pane')) return { kind: 'meat', variant: 'breaded', tone: '#D9963C' };
      if (has(n, 'steak')) return { kind: 'meat', variant: 'patty', tone: '#5A3420' };
      if (has(n, 'galette', 'pomme de terre', 'potato')) return { kind: 'meat', variant: 'patty', tone: '#E1B452' };
      if (has(n, 'kofte')) return { kind: 'meat', variant: 'sausage', tone: '#8A5530' };
      if (has(n, 'hachee', 'minced')) return { kind: 'meat', variant: 'chunks', tone: '#7A4A2B' };
      if (has(n, 'poulet', 'chicken', 'brochette')) return { kind: 'meat', variant: 'chunks', tone: '#D9A55E' };
      return { kind: 'meat', variant: 'chunks', tone: '#A8642F' };
    }
    if (has(p, 'sauce')) return { kind: 'sauce', tone: pick(SAUCE_TONES, n, hashTone(n)) };
    if (has(p, 'crudite', 'veggie', 'legume') && has(n, 'tomate', 'tomato', 'oignon', 'onion', 'mais', 'corn', 'salade', 'lettuce')) {
      const variant = has(n, 'tomate', 'tomato') ? 'tomato' : has(n, 'oignon', 'onion') ? 'onion' : has(n, 'mais', 'corn') ? 'corn' : 'lettuce';
      return { kind: 'veg', variant, tone: '#5FA845' };
    }
    if (has(p, 'frite', 'fries')) {
      return { kind: 'fries', variant: has(n, 'cheddar', 'fromage') ? 'cheese' : has(n, 'oignon', 'onion') ? 'onion' : 'plain', tone: '#F2C14E' };
    }
    if (has(p, 'boisson', 'drink')) {
      const tone = pick(DRINK_TONES, n, '#3B9AE1');
      return { kind: 'drink', variant: has(n, 'eau', 'water') ? 'bottle' : 'can', tone };
    }
    // extras : fromages, œuf, bacon…
    if (has(n, 'cheddar')) return { kind: 'cheese', variant: 'slice', tone: '#F29A1F' };
    if (has(n, 'gruyere', 'raclette', 'emmental')) return { kind: 'cheese', variant: 'wedge', tone: '#F4D56A' };
    if (has(n, 'blanc', 'chevre', 'cream')) return { kind: 'cheese', variant: 'dollop', tone: '#F7F3E8' };
    if (has(n, 'fromage', 'cheese')) return { kind: 'cheese', variant: 'slice', tone: '#F2C230' };
    if (has(n, 'salade', 'lettuce')) return { kind: 'veg', variant: 'lettuce', tone: '#5FA845' };
    if (has(n, 'mais', 'corn')) return { kind: 'veg', variant: 'corn', tone: '#F4C21F' };
    if (has(n, 'tomate', 'tomato')) return { kind: 'veg', variant: 'tomato', tone: '#E0452F' };
    if (has(n, 'oignon', 'onion')) return { kind: 'veg', variant: 'onion', tone: '#B25C9E' };
    if (has(n, 'sauce')) return { kind: 'sauce', tone: pick(SAUCE_TONES, n, hashTone(n)) };
    return { kind: 'plate', tone: hashTone(n) };
  }

  // produit ou catégorie : le nom de la catégorie aide (« Burgers », « Boissons »…)
  const cat = of === 'category' ? n : p;
  if (has(cat, 'supplement', 'extra') || has(n, 'supplement', 'en plus')) {
    if (has(n, 'sauce')) return { kind: 'sauce', tone: pick(SAUCE_TONES, n, '#E39A5B') };
    if (has(n, 'gruyere', 'raclette', 'emmental')) return { kind: 'cheese', variant: 'wedge', tone: '#F4D56A' };
    if (has(n, 'blanc', 'chevre', 'cream')) return { kind: 'cheese', variant: 'dollop', tone: '#F7F3E8' };
    return { kind: 'cheese', variant: 'slice', tone: '#F29A1F' };
  }
  if (has(n, 'tacos') || has(cat, 'tacos')) return { kind: 'tacos', tone: '#E6B35E', n: tacosCount(n) };
  if (has(n, 'burger', 'hamburger') || has(cat, 'burger')) return { kind: 'burger', tone: '#D99A4E', n: burgerPatties(n) };
  if (has(n, 'galette', 'wrap', 'durum') || has(cat, 'galette', 'wrap')) return { kind: 'wrap', tone: '#E9C27A' };
  if (has(n, 'salade', 'salad') || has(cat, 'salade', 'salad')) return { kind: 'salad', tone: '#5FA845' };
  if (has(n, 'frite', 'fries') || has(cat, 'frite', 'fries')) {
    return { kind: 'fries', variant: has(n, 'cheddar', 'fromage') ? 'cheese' : 'plain', tone: '#F2C14E' };
  }
  if (has(cat, 'boisson', 'drink') || has(n, 'oasis', 'coca', 'eau', 'water', 'jus', 'the ', 'ice tea', 'sprite', 'fanta')) {
    return { kind: 'drink', variant: has(n, 'eau', 'water') ? 'bottle' : has(n, '50cl') ? 'bottle' : 'can', tone: pick(DRINK_TONES, n, '#3B9AE1') };
  }
  if (has(cat, 'dessert') || has(n, 'tarte', 'tiramisu', 'gateau', 'cookie', 'glace', 'brownie', 'cheesecake')) {
    return { kind: 'dessert', variant: has(n, 'tiramisu') ? 'tiramisu' : has(n, 'tarte') ? 'tart' : 'cake', tone: has(n, 'daim') ? '#B8793E' : '#C58E55' };
  }
  if (has(n, 'kebab', 'sandwich', 'brochette', 'kofte', 'merguez', 'saucisse', 'panini', 'baguette') || has(cat, 'sandwich')) {
    return { kind: 'sandwich', tone: '#DDAA62' };
  }
  return { kind: 'plate', tone: hashTone(n) };
}

function tacosCount(n: string): number {
  const m = n.match(/\b([1-4])\s*viande/);
  return m ? Number(m[1]) : 2;
}

function burgerPatties(n: string): number {
  if (has(n, 'triple')) return 3;
  if (has(n, 'double', 'big')) return 2;
  return 1;
}
