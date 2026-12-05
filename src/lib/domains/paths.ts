/**
 * Début des adresses internes d'un site de snack, selon l'adresse que le visiteur voit :
 *   · sur la plateforme  /fr/<snack>/checkout  → les liens commencent par /fr/<snack>
 *   · sur le domaine du snack  /fr/checkout    → les liens commencent par /fr  (le nom interne du snack n'apparaît jamais)
 * Module PUR, sans dépendance (utilisable côté navigateur).
 */
export function siteBasePath(locale: string, slug: string, visiblePath: string): string {
  const prefixed = `/${locale}/${slug}`;
  if (!visiblePath) return prefixed; // rendu serveur : forme complète (elle fonctionne aussi sur le domaine du snack, redirigée)
  if (visiblePath === prefixed || visiblePath.startsWith(`${prefixed}/`)) return prefixed;
  if (visiblePath === `/${locale}` || visiblePath.startsWith(`/${locale}/`)) return `/${locale}`;
  return prefixed;
}
