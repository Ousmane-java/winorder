import type {
  Catalog,
  CatalogGroup,
  CatalogOption,
  CatalogProduct,
  GroupSelection,
  LineConfig,
  LineError,
  LineSelections,
  OrderItemSnapshot,
  PricedLine,
  ProductGroupLink,
} from './types';

/**
 * Moteur de règles et de prix. Le MÊME code tourne dans le navigateur (pour guider le client)
 * et sur le serveur (pour valider et recalculer le prix — le serveur ne fait jamais confiance
 * au navigateur).
 */

export function findProduct(catalog: Catalog, id: string): CatalogProduct | undefined {
  return catalog.products.find((p) => p.id === id);
}

/** Groupes à afficher : les groupes "menu seulement" n'apparaissent qu'en mode menu. */
export function activeLinks(product: CatalogProduct, isMenu: boolean): ProductGroupLink[] {
  return product.groups.filter((g) => isMenu || !g.menuOnly);
}

export function selectedCount(sel: GroupSelection | undefined): number {
  return (sel ?? []).reduce((n, s) => n + s.qty, 0);
}

type GroupComputation = {
  count: number;
  appliedCents: number;
  perOption: { option: CatalogOption; qty: number; appliedCents: number }[];
  errors: LineError[];
};

function computeGroup(link: ProductGroupLink, group: CatalogGroup, sel: GroupSelection): GroupComputation {
  const errors: LineError[] = [];
  const perOption: GroupComputation['perOption'] = [];
  const seen = new Set<string>();
  let slot = 0;
  let count = 0;
  let appliedCents = 0;

  for (const s of sel) {
    const option = group.options.find((o) => o.id === s.optionId);
    if (!option) {
      errors.push({ code: 'unknown_option', groupId: link.groupId });
      continue;
    }
    if (!Number.isInteger(s.qty) || s.qty < 1 || s.qty > 20) {
      errors.push({ code: 'quantity', groupId: link.groupId });
      continue;
    }
    if (seen.has(s.optionId)) {
      errors.push({ code: 'repeat', groupId: link.groupId });
      continue;
    }
    seen.add(s.optionId);
    if (!option.isAvailable) errors.push({ code: 'option_unavailable', groupId: link.groupId });
    if (s.qty > 1 && !link.rules.allowRepeat) errors.push({ code: 'repeat', groupId: link.groupId });

    let applied = 0;
    for (let i = 0; i < s.qty; i++) {
      if (slot >= link.rules.freeCount) applied += option.priceCents;
      slot++;
    }
    appliedCents += applied;
    count += s.qty;
    perOption.push({ option, qty: s.qty, appliedCents: applied });
  }

  if (count < link.rules.min) {
    errors.push({ code: 'min', groupId: link.groupId, missing: link.rules.min - count });
  }
  if (count > link.rules.max) errors.push({ code: 'max', groupId: link.groupId });

  return { count, appliedCents, perOption, errors };
}

export function priceLine(catalog: Catalog, cfg: LineConfig): PricedLine {
  const errors: LineError[] = [];
  const product = findProduct(catalog, cfg.productId);

  if (!product || !product.isAvailable || !product.orderable) {
    return { errors: [{ code: 'product_unavailable' }], unitCents: 0, lineCents: 0 };
  }
  if (cfg.isMenu && (product.menuExtraCents == null || !product.menuOrderable)) {
    errors.push({ code: 'menu_unavailable' });
  }
  if (!Number.isInteger(cfg.quantity) || cfg.quantity < 1 || cfg.quantity > 50) {
    errors.push({ code: 'quantity' });
  }

  let unit = product.priceCents + (cfg.isMenu && product.menuExtraCents != null ? product.menuExtraCents : 0);

  const links = activeLinks(product, cfg.isMenu);
  const allowed = new Set(links.map((l) => l.groupId));
  for (const gid of Object.keys(cfg.selections)) {
    if (!allowed.has(gid) && selectedCount(cfg.selections[gid]) > 0) {
      errors.push({ code: 'unknown_option', groupId: gid });
    }
  }

  for (const link of links) {
    const group = catalog.groups[link.groupId];
    if (!group) continue;
    const result = computeGroup(link, group, cfg.selections[link.groupId] ?? []);
    unit += result.appliedCents;
    errors.push(...result.errors);
  }

  const knownIngredients = new Set(product.ingredients.map((i) => i.key));
  for (const key of cfg.removed) {
    if (!knownIngredients.has(key)) errors.push({ code: 'unknown_ingredient' });
  }

  return { errors, unitCents: unit, lineCents: unit * cfg.quantity };
}

/** Sélection de départ : les options marquées "par défaut" (ex. salade, tomate, oignon). */
export function defaultSelections(catalog: Catalog, product: CatalogProduct, isMenu: boolean): LineSelections {
  const out: LineSelections = {};
  for (const link of activeLinks(product, isMenu)) {
    const group = catalog.groups[link.groupId];
    if (!group) continue;
    const defaults = group.options.filter((o) => o.isDefault && o.isAvailable).slice(0, link.rules.max);
    if (defaults.length > 0) out[link.groupId] = defaults.map((o) => ({ optionId: o.id, qty: 1 }));
  }
  return out;
}

/** Instantané enregistré dans la commande : noms bilingues + prix réellement appliqués. */
export function buildSnapshot(catalog: Catalog, cfg: LineConfig): OrderItemSnapshot {
  const product = findProduct(catalog, cfg.productId)!;
  const priced = priceLine(catalog, cfg);

  const selections: OrderItemSnapshot['selections'] = [];
  for (const link of activeLinks(product, cfg.isMenu)) {
    const group = catalog.groups[link.groupId];
    const sel = cfg.selections[link.groupId] ?? [];
    if (!group || sel.length === 0) continue;
    const result = computeGroup(link, group, sel);
    selections.push({
      group: group.name,
      options: result.perOption.map((p) => ({
        name: p.option.name,
        qty: p.qty,
        price_cents: p.appliedCents,
      })),
    });
  }

  const removed = product.ingredients
    .filter((i) => cfg.removed.includes(i.key))
    .map((i) => ({ fr: i.fr, en: i.en }));

  return {
    product_id: product.id,
    product_name: product.name,
    is_menu: cfg.isMenu,
    quantity: cfg.quantity,
    unit_price_cents: priced.unitCents,
    line_total_cents: priced.lineCents,
    note: cfg.note.trim().slice(0, 200),
    selections,
    removed,
  };
}

/** Message de règle affiché au client, ex. "Choisis 2" / "Jusqu'à 2" / "Facultatif". */
export function ruleKind(rules: { min: number; max: number }): 'exact' | 'range' | 'upto' | 'optional' {
  if (rules.min === rules.max) return 'exact';
  if (rules.min > 0) return 'range';
  return rules.max === 1 ? 'optional' : 'upto';
}
