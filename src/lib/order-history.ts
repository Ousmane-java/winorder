import { findProduct, priceLine } from '@/lib/catalog/pricing';
import type { Catalog, LineConfig } from '@/lib/catalog/types';
import { createPersistedStore } from './persisted-store';

/**
 * Historique LOCAL des dernières commandes de cet appareil (pour « Recommander »).
 * Il ne contient ni téléphone ni adresse : un prénom, une date et les choix du panier. Il reste sur l'appareil.
 */
export type HistoryEntry = {
  token: string;
  name: string;
  /** date de la commande (ISO) */
  at: string;
  lines: LineConfig[];
};

export const MAX_HISTORY = 5;

const clean = (raw: unknown): HistoryEntry[] => {
  if (!Array.isArray(raw)) return [];
  const out: HistoryEntry[] = [];
  for (const item of raw) {
    const e = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    if (typeof e.token !== 'string' || typeof e.at !== 'string' || !Array.isArray(e.lines)) continue;
    const lines = e.lines.filter((l): l is LineConfig => Boolean(l) && typeof l === 'object' && typeof (l as LineConfig).productId === 'string');
    if (lines.length === 0) continue;
    out.push({ token: e.token, name: typeof e.name === 'string' ? e.name.slice(0, 60) : '', at: e.at, lines });
    if (out.length >= MAX_HISTORY) break;
  }
  return out;
};

const EMPTY: HistoryEntry[] = [];

export const historyStore = createPersistedStore<HistoryEntry[]>({
  key: (slug) => `winorder:orders:${slug}`,
  empty: EMPTY,
  parse: (raw) => {
    try {
      const list = clean(raw ? JSON.parse(raw) : []);
      return list.length === 0 ? EMPTY : list;
    } catch {
      return EMPTY;
    }
  },
  serialize: (list) => JSON.stringify(list),
});

/** Ajoute une commande en tête de l'historique (5 au maximum, jamais deux fois la même). */
export function rememberOrder(slug: string, entry: HistoryEntry) {
  historyStore.update(slug, (prev) => [entry, ...prev.filter((e) => e.token !== entry.token)].slice(0, MAX_HISTORY));
}

export function forgetOrders(slug: string) {
  historyStore.update(slug, (prev) => (prev.length === 0 ? prev : EMPTY));
}

/** Numéro de table lu dans un lien ou un QR code (`?table=12`), gardé pour la commande en cours. */
export const tableStore = createPersistedStore<string | null>({
  key: (slug) => `winorder:table:${slug}`,
  empty: null,
  parse: (raw) => (raw && /^[A-Za-z0-9 -]{1,10}$/.test(raw) ? raw : null),
  serialize: (v) => v ?? '',
});

/**
 * Ce qu'on peut remettre au panier d'une ancienne commande, avec la carte d'AUJOURD'HUI :
 * - produit disparu : pas ajouté, mais compté (le client est prévenu, jamais d'erreur silencieuse) ;
 * - règle changée ou option épuisée : ajouté quand même, compté « à corriger » (le mécanisme « À corriger » du panier prend le relais).
 */
export function classifyReorder(catalog: Catalog, configs: LineConfig[]): { addable: LineConfig[]; fix: number; missing: number } {
  const addable: LineConfig[] = [];
  let fix = 0;
  let missing = 0;
  for (const cfg of configs) {
    if (!findProduct(catalog, cfg.productId)) {
      missing++;
      continue;
    }
    if (priceLine(catalog, cfg).errors.length > 0) fix++;
    addable.push({ ...cfg, quantity: Math.min(50, Math.max(1, Math.floor(cfg.quantity) || 1)) });
  }
  return { addable, fix, missing };
}
