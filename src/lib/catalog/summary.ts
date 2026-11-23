import type { Locale } from '@/i18n/config';
import { loc } from '@/i18n/config';
import { activeLinks, findProduct } from './pricing';
import type { Catalog, LineConfig } from './types';

export type LineSummary = {
  /** ex. [{ group: "Viandes", value: "Kebab, Steak" }] */
  groups: { group: string; value: string }[];
  removed: string[];
};

/** Résumé lisible des choix d'une ligne (panier, récapitulatif). */
export function summarizeLine(catalog: Catalog, cfg: LineConfig, locale: Locale): LineSummary {
  const product = findProduct(catalog, cfg.productId);
  if (!product) return { groups: [], removed: [] };

  const groups: LineSummary['groups'] = [];
  for (const link of activeLinks(product, cfg.isMenu)) {
    const group = catalog.groups[link.groupId];
    const sel = cfg.selections[link.groupId] ?? [];
    if (!group || sel.length === 0) continue;
    const names = sel
      .map((s) => {
        const option = group.options.find((o) => o.id === s.optionId);
        if (!option) return null;
        const name = loc(option.name, locale);
        return s.qty > 1 ? `${s.qty}× ${name}` : name;
      })
      .filter(Boolean)
      .join(', ');
    if (names) groups.push({ group: loc(group.name, locale), value: names });
  }

  const removed = product.ingredients.filter((i) => cfg.removed.includes(i.key)).map((i) => (locale === 'en' ? i.en || i.fr : i.fr));
  return { groups, removed };
}
