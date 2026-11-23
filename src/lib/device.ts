const KEY = 'winorder:device';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Identifiant aléatoire propre à ce navigateur, gardé sur l'appareil.
 * Il sert à distinguer deux clients qui partagent le même Wi-Fi (celui du snack) : ils ne se gênent jamais.
 * Ce n'est pas un moyen de suivre quelqu'un : il n'est lié à aucune identité et part avec les données de la commande.
 */
export function getDeviceId(): string | undefined {
  try {
    let id = window.localStorage.getItem(KEY);
    if (!id || !UUID.test(id)) {
      id = crypto.randomUUID();
      window.localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return undefined; // stockage bloqué : la commande passe quand même, avec les limites par défaut
  }
}
