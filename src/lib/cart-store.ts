import type { LineConfig } from '@/lib/catalog/types';
import { createPersistedStore } from './persisted-store';

export type CartLine = { id: string; config: LineConfig };
export type OrderMode = 'dine_in' | 'takeaway';

const EMPTY_CART: CartLine[] = [];

/** Panier d'un snack : une seule copie, partagée par toutes les pages ouvertes sur cet appareil. */
export const cartStore = createPersistedStore<CartLine[]>({
  key: (slug) => `winorder:cart:${slug}:v1`,
  empty: EMPTY_CART,
  parse: (raw) => {
    if (!raw) return EMPTY_CART;
    try {
      const data: unknown = JSON.parse(raw);
      if (!Array.isArray(data)) return EMPTY_CART;
      const lines = data.filter(
        (l): l is CartLine => Boolean(l) && typeof l === 'object' && typeof (l as CartLine).id === 'string' && Boolean((l as CartLine).config),
      );
      return lines.length === 0 ? EMPTY_CART : lines;
    } catch {
      return EMPTY_CART;
    }
  },
  serialize: (lines) => JSON.stringify(lines),
});

/** Mode choisi (sur place / à emporter), retenu pour la prochaine visite. */
export const modeStore = createPersistedStore<OrderMode | null>({
  key: (slug) => `winorder:mode:${slug}`,
  empty: null,
  parse: (raw) => (raw === 'dine_in' || raw === 'takeaway' ? raw : null),
  serialize: (mode) => mode ?? '',
});

/** Catégories de suggestions déjà proposées pour la commande en cours : chacune n'est proposée qu'UNE fois (jusqu'à la prochaine commande). */
export const proposedStore = createPersistedStore<string[]>({
  key: (slug) => `winorder:proposed:${slug}`,
  empty: [],
  parse: (raw) => {
    try {
      const data: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(data) ? data.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  },
  serialize: (ids) => JSON.stringify(ids),
});
