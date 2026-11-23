'use client';

import { Plus } from 'lucide-react';
import { loc } from '@/i18n/config';
import type { CatalogProduct } from '@/lib/catalog/types';
import { cn, formatPrice } from '@/lib/utils';
import { ItemImage } from './item-image';
import { useSite } from './site-context';

/** Faut-il ouvrir la fiche (choix, menu, ingrédients) ou peut-on ajouter directement ? */
export function needsConfig(p: CatalogProduct): boolean {
  return p.menuExtraCents != null || p.groups.some((g) => !g.menuOnly) || p.ingredients.length > 0;
}

export function ProductCard({ product, variant }: { product: CatalogProduct; variant: 'grid' | 'list' | 'compact' }) {
  const { locale, dict, openProduct, quickAdd } = useSite();
  const unavailable = !product.isAvailable || !product.orderable;
  const name = loc(product.name, locale);
  const description = loc(product.description, locale);
  const price = formatPrice(product.priceCents, locale);

  const open = () => !unavailable && openProduct(product.id);
  const add = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (unavailable) return;
    if (needsConfig(product)) openProduct(product.id);
    else quickAdd(product);
  };

  if (variant === 'list') {
    return (
      <div
        role="button"
        tabIndex={unavailable ? -1 : 0}
        onClick={open}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open())}
        aria-disabled={unavailable}
        className={cn(
          'group flex items-start gap-3 rounded-card px-2 py-3 transition',
          unavailable ? 'opacity-50' : 'cursor-pointer hover:bg-ink/[0.04]',
        )}
      >
        <ItemImage src={product.imageUrl} visual={product.visual} alt="" className="size-20 shrink-0 rounded-[calc(var(--radius)*0.8)]" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <h3 className="text-[17px] font-bold leading-tight">{name}</h3>
            <span className="mb-1 min-w-4 flex-1 self-end border-b-2 border-dotted border-line" aria-hidden />
            <span className="text-[17px] font-extrabold tabular-nums text-accent">{price}</span>
          </div>
          {description && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{description}</p>}
          {unavailable && <p className="mt-1 text-xs font-bold uppercase tracking-wide text-danger">{dict.menu.unavailable}</p>}
        </div>
        <button
          type="button"
          onClick={add}
          disabled={unavailable}
          aria-label={`${dict.hero.add} ${name}`}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-fg transition active:scale-90 disabled:opacity-30"
        >
          <Plus className="size-5" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <article
      onClick={open}
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-card border border-line bg-surface transition',
        unavailable ? 'opacity-55' : 'cursor-pointer hover:-translate-y-0.5 hover:shadow-lg hover:shadow-ink/10',
        variant === 'compact' && 'w-64 shrink-0 snap-start sm:w-auto',
      )}
    >
      <div className="overflow-hidden">
        <ItemImage
          src={product.imageUrl}
          visual={product.visual}
          alt=""
          art="bleed"
          className="aspect-[4/3] w-full transition-transform duration-700 ease-out group-hover:scale-[1.06]"
        />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <h3 className="heading text-xl leading-tight">{name}</h3>
        {description && <p className="line-clamp-2 text-sm leading-snug text-muted">{description}</p>}
        <div className="mt-auto flex items-end justify-between gap-3 pt-3">
          <div>
            <p className="text-lg font-extrabold tabular-nums">{price}</p>
            {unavailable ? (
              <p className="text-xs font-bold uppercase tracking-wide text-danger">{dict.menu.unavailable}</p>
            ) : (
              product.menuExtraCents != null &&
              product.menuOrderable && <p className="text-xs font-semibold text-accent">{dict.menu.menuBadge}</p>
            )}
          </div>
          <button
            type="button"
            onClick={add}
            disabled={unavailable}
            aria-label={`${dict.hero.add} ${name}`}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-fg shadow-sm transition active:scale-90 group-hover:brightness-95 disabled:opacity-30"
          >
            <Plus className="size-5" aria-hidden />
          </button>
        </div>
      </div>
    </article>
  );
}
