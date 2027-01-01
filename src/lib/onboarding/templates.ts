import { SELECTABLE_TEMPLATES, TEMPLATES } from '@/lib/design/templates';

/**
 * Choix proposés à la création d'un snack.
 *  - MENU_TEMPLATES : le point de départ de la carte (modèle « snack » = catégories, produits et choix déjà réglés).
 *  - THEME_TEMPLATES : les gabarits de design du site (les mêmes que dans « Mon site »).
 */
export const MENU_TEMPLATES = [
  { key: 'snack', title: 'Modèle restaurant', text: 'Tacos, burgers, sandwichs, galettes, salades, boissons, desserts et suppléments, avec viandes, sauces, crudités, extras et menus déjà réglés. Il ne reste qu’à ajuster les prix.' },
  { key: 'empty', title: 'Carte vide', text: 'On construit la carte de zéro (ou on l’importe depuis un fichier tableur).' },
] as const;

export const THEME_TEMPLATES = SELECTABLE_TEMPLATES.map((key) => ({ key, title: TEMPLATES[key].label, text: TEMPLATES[key].tagline }));

/** « default » : ancienne valeur, encore acceptée (elle s'affiche comme « Maison »). */
export const THEME_TEMPLATE_KEYS: readonly string[] = [...SELECTABLE_TEMPLATES, 'default'];
