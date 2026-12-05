import { LEGAL } from '@/lib/marketing/legal';

/** Winorder, prestataire technique des snacks (éditeur de la plateforme). Les valeurs viennent de src/lib/marketing/legal.ts. */
export const PLATFORM = {
  name: 'Winorder',
  company: LEGAL.company,
  website: LEGAL.website,
  contactEmail: LEGAL.contactEmail,
};

/**
 * Durée de conservation des données personnelles des commandes, identique pour tous les snacks :
 * c'est la valeur réellement appliquée par l'anonymisation automatique (ORDER_RETENTION_DAYS, minimum 30, 365 par défaut).
 * Les textes publiés affichent TOUJOURS cette valeur-là, jamais une promesse différente.
 */
export function retentionDays(): number {
  return Math.max(30, Number(process.env.ORDER_RETENTION_DAYS) || 365);
}

/** Les 14 allergènes à déclaration obligatoire (règlement UE 1169/2011), dans l'ordre d'affichage. */
export const ALLERGEN_KEYS = [
  'gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs',
] as const;
