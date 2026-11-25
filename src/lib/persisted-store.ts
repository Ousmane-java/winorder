/**
 * Petit magasin de données partagé, enregistré sur l'appareil (localStorage), valable pour TOUTES les pages ouvertes.
 *
 * Pourquoi : Next.js garde les pages précédentes en mémoire, cachées (accueil, caisse, suivi de commande…).
 * Si chaque page gardait SON panier en mémoire puis l'écrivait dans le stockage, une page cachée qui se réaffiche
 * écraserait le panier tout neuf avec son ancienne copie (bug « le panier est vide »). Ici il n'y a qu'UNE copie :
 * toutes les pages la lisent et la modifient au même endroit, et rien n'est écrit sans changement réel.
 */

type Listener = () => void;

export type PersistedStore<T> = {
  /** Valeur actuelle (même référence tant que rien ne change : compatible `useSyncExternalStore`). */
  get(slug: string): T;
  /** Remplace la valeur à partir de la valeur la plus récente (jamais d'une copie périmée). */
  update(slug: string, change: (previous: T) => T): void;
  subscribe(listener: Listener): () => void;
};

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function createPersistedStore<T>(options: {
  key: (slug: string) => string;
  empty: T;
  /** Lit le texte enregistré ; renvoie `empty` si le contenu est absent ou abîmé. */
  parse: (raw: string | null) => T;
  serialize: (value: T) => string;
  /** Pour les tests : un faux stockage. Par défaut, celui du navigateur. */
  storage?: () => StorageLike | null;
}): PersistedStore<T> {
  const memory = new Map<string, T>();
  const loaded = new Set<string>();
  const listeners = new Set<Listener>();
  let watching = false;

  const storage = (): StorageLike | null => {
    if (options.storage) return options.storage();
    try {
      return typeof window === 'undefined' ? null : window.localStorage;
    } catch {
      return null; // stockage bloqué (navigation privée…) : on garde tout en mémoire
    }
  };

  const notify = () => listeners.forEach((l) => l());

  const load = (slug: string) => {
    let raw: string | null = null;
    try {
      raw = storage()?.getItem(options.key(slug)) ?? null;
    } catch {
      raw = null;
    }
    memory.set(slug, options.parse(raw));
    loaded.add(slug);
  };

  const get = (slug: string): T => {
    if (!loaded.has(slug)) load(slug);
    return memory.get(slug) ?? options.empty;
  };

  return {
    get,
    update(slug, change) {
      const previous = get(slug);
      const next = change(previous);
      if (Object.is(next, previous)) return;
      memory.set(slug, next);
      try {
        storage()?.setItem(options.key(slug), options.serialize(next));
      } catch {
        /* stockage plein ou bloqué : la valeur reste en mémoire */
      }
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      // un autre onglet a modifié le stockage : on relit la dernière valeur
      if (!watching && typeof window !== 'undefined') {
        watching = true;
        window.addEventListener('storage', (e) => {
          if (!e.key) return;
          for (const slug of loaded) {
            if (e.key === options.key(slug)) {
              load(slug);
              notify();
            }
          }
        });
      }
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
