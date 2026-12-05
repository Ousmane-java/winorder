/**
 * Choix proposés à la création d'un snack.
 *  - MENU_TEMPLATES : le point de départ de la carte (modèle « snack » = catégories, produits et choix déjà réglés).
 *  - THEME_TEMPLATES : le gabarit de design du site. Un seul pour l'instant (« default » = l'apparence actuelle) :
 *    la refonte du design ajoute ici ses gabarits ; la colonne `tenants.theme_template` les référence par `key`.
 */
export const MENU_TEMPLATES = [
  { key: 'snack', title: 'Modèle snack', text: 'Tacos, burgers, sandwichs, galettes, salades, boissons, desserts et suppléments, avec viandes, sauces, crudités, extras et menus déjà réglés. Il ne reste qu’à ajuster les prix.' },
  { key: 'empty', title: 'Carte vide', text: 'On construit la carte de zéro (ou on l’importe depuis un fichier tableur).' },
] as const;

export const THEME_TEMPLATES = [{ key: 'default', title: 'Standard', text: 'L’apparence actuelle : couleurs, polices et logo du snack.' }] as const;

export const THEME_TEMPLATE_KEYS = THEME_TEMPLATES.map((t) => t.key) as readonly string[] as readonly [string, ...string[]];
