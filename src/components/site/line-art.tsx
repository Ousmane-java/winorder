'use client';

import { loc } from '@/i18n/config';
import type { Catalog, CatalogOption, CatalogProduct, LineConfig } from '@/lib/catalog/types';
import { cn } from '@/lib/utils';
import { ItemImage } from './item-image';

/** Les options choisies pour une ligne de panier (avec leur image), dans l'ordre d'affichage. */
export function lineOptions(catalog: Catalog, config: LineConfig): CatalogOption[] {
  const out: CatalogOption[] = [];
  for (const groupId of Object.keys(config.selections)) {
    const group = catalog.groups[groupId];
    if (!group) continue;
    for (const s of config.selections[groupId] ?? []) {
      const option = group.options.find((o) => o.id === s.optionId);
      if (option) out.push(option);
    }
  }
  return out;
}

/** Pastilles d'images qui se chevauchent : un coup d'œil suffit pour relire sa commande. */
export function OptionStack({ options, max = 6, size = 'size-7', locale = 'fr' }: { options: CatalogOption[]; max?: number; size?: string; locale?: 'fr' | 'en' }) {
  const shown = options.slice(0, max);
  const rest = options.length - shown.length;
  if (shown.length === 0) return null;
  return (
    <ul className="flex items-center -space-x-2" aria-label={options.map((o) => loc(o.name, locale)).join(', ')}>
      {shown.map((o, i) => (
        <li key={`${o.id}-${i}`} className="anim-token-in" style={{ animationDelay: `${i * 40}ms` }}>
          <ItemImage src={o.imageUrl} visual={o.visual} className={cn(size, 'rounded-full ring-2 ring-surface')} />
        </li>
      ))}
      {rest > 0 && (
        <li className={cn(size, 'grid place-items-center rounded-full bg-ink text-[10px] font-extrabold text-bg ring-2 ring-surface')}>+{rest}</li>
      )}
    </ul>
  );
}

export function ProductThumb({ product, className }: { product: CatalogProduct; className?: string }) {
  return <ItemImage src={product.imageUrl} visual={product.visual} className={cn('rounded-[calc(var(--radius)*0.8)]', className)} />;
}
