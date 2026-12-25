import { createPersistedStore } from '@/lib/persisted-store';

/** Les 14 allergènes à déclaration obligatoire (règlement UE 1169/2011), dans l'ordre d'affichage. */
export const ALLERGEN_KEYS = [
  'gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs',
] as const;
export type AllergenKey = (typeof ALLERGEN_KEYS)[number];

const KNOWN = new Set<string>(ALLERGEN_KEYS);

/** Ne garde que les allergènes réglementaires, sans doublon, dans l'ordre officiel. */
export function cleanAllergens(list: readonly string[]): AllergenKey[] {
  const set = new Set(list);
  return ALLERGEN_KEYS.filter((k) => set.has(k));
}

/** Allergènes réglementaires d'un produit (les clés inconnues sont ignorées). */
export function productAllergens(product: { allergens: readonly string[] }): AllergenKey[] {
  return cleanAllergens(product.allergens.filter((a) => KNOWN.has(a)));
}

type Declared = { allergens: readonly string[]; allergensDeclared?: boolean };

/** Le snack a-t-il renseigné ce produit ? Une liste vide sans déclaration veut dire « on ne sait pas ». */
export function allergensKnown(product: Declared): boolean {
  return product.allergensDeclared === true || productAllergens(product).length > 0;
}

/** Faut-il cacher le produit ? Oui s'il contient un allergène exclu, ou si on ne sait pas ce qu'il contient. */
export function containsExcluded(product: Declared, excluded: readonly string[]): boolean {
  if (excluded.length === 0) return false;
  if (!allergensKnown(product)) return true;
  return product.allergens.some((a) => excluded.includes(a));
}

const EMPTY: AllergenKey[] = [];

/** Filtre « allergènes à éviter » mémorisé sur l'appareil, par snack (jamais envoyé au serveur). */
export const allergenFilterStore = createPersistedStore<AllergenKey[]>({
  key: (slug) => `winorder:allergen-filter:${slug}`,
  empty: EMPTY,
  parse: (raw) => {
    if (!raw) return EMPTY;
    try {
      const value: unknown = JSON.parse(raw);
      if (!Array.isArray(value)) return EMPTY;
      const clean = cleanAllergens(value.filter((v): v is string => typeof v === 'string'));
      return clean.length === 0 ? EMPTY : clean;
    } catch {
      return EMPTY;
    }
  },
  serialize: (value) => JSON.stringify(value),
});
