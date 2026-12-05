'use client';

import { Plus } from 'lucide-react';
import { loc } from '@/i18n/config';
import type { CatalogProduct } from '@/lib/catalog/types';
import { TEMPLATES } from '@/lib/design/templates';
import { cn, formatPrice } from '@/lib/utils';
import { ItemImage } from '../../item-image';
import { needsConfig } from '../../product-card';
import { useSite } from '../../site-context';
import { AllergenLine, OriginBadge } from '../shared/compliance';

/** Ouvre la fiche ou ajoute directement : le même geste pour toutes les cartes de produits. */
export function useProductActions(product: CatalogProduct) {
  const { openProduct, quickAdd } = useSite();
  const unavailable = !product.isAvailable || !product.orderable;
  return {
    unavailable,
    open: () => !unavailable && openProduct(product.id),
    add: () => {
      if (unavailable) return;
      if (needsConfig(product)) openProduct(product.id);
      else quickAdd(product);
    },
  };
}

/**
 * Carte produit du gabarit : photo arrondie, nom, description, prix TTC, allergènes, origine.
 * Mobile : ligne compacte (texte à gauche, photo à droite) pour parcourir vite ; ordinateur : grande photo au-dessus.
 * Toute la carte ouvre la fiche (le nom est le vrai bouton, étiré sur la carte) ; le « + » ajoute ou ouvre les choix.
 * La variante (photo / sticker / menu) vient du gabarit : voir TemplateVariants.
 */
export function MaisonProductCard({ product }: { product: CatalogProduct }) {
  const { locale, dict, tenant } = useSite();
  const variant = TEMPLATES[tenant.template].variants.card;
  const { unavailable, open, add } = useProductActions(product);
  const name = loc(product.name, locale);
  const description = loc(product.description, locale);
  const price = formatPrice(product.priceCents, locale);

  const badges = (
    <>
      {unavailable ? (
        <span className="rounded-full bg-danger-soft px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-danger">{dict.menu.unavailable}</span>
      ) : (
        product.menuExtraCents != null && product.menuOrderable && <span className="rounded-full bg-warn-soft px-2.5 py-0.5 text-[11px] font-bold text-warn">{dict.menu.menuBadge}</span>
      )}
      <OriginBadge origin={product.origin} className="max-w-[12rem]" />
    </>
  );

  if (variant === 'menu') {
    // « carte de restaurant » : nom ····· prix, description en dessous
    return (
      <article className={cn('group relative flex gap-4 border-b border-dotted border-ink/25 py-4', unavailable ? 'opacity-60' : 'transition-colors hover:bg-accent-soft/60')}>
        <div className="min-w-0 flex-1">
          <h3 className="flex items-baseline gap-3">
            <button type="button" onClick={open} disabled={unavailable} className="heading text-left text-xl leading-snug outline-offset-4 after:absolute after:inset-0 after:content-[''] disabled:cursor-not-allowed">
              {name}
            </button>
            <span className="mb-1 min-w-6 flex-1 self-end border-b border-dotted border-ink/30" aria-hidden />
            <span className="shrink-0 text-lg font-bold tabular-nums">{price}</span>
          </h3>
          {description && <p className="mt-1 line-clamp-2 text-[14px] leading-snug text-muted">{description}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">{badges}</div>
          <AllergenLine product={product} className="mt-1.5" />
        </div>
        <button
          type="button"
          onClick={add}
          disabled={unavailable}
          aria-label={`${dict.hero.add} ${name}`}
          className="relative z-10 grid size-11 shrink-0 place-items-center self-center rounded-full border border-ink/20 text-ink transition hover:bg-accent hover:text-accent-fg active:scale-90 disabled:opacity-0"
        >
          <Plus className="size-5" strokeWidth={2.4} aria-hidden />
        </button>
      </article>
    );
  }

  const sticker = variant === 'sticker';
  return (
    <article
      className={cn(
        'group relative flex min-w-0 gap-4 md:flex-col md:gap-0',
        sticker
          ? 'rounded-card border-2 border-ink bg-surface p-3 shadow-card transition duration-200 md:hover:-translate-y-1'
          : 'rounded-card transition duration-300 md:hover:-translate-y-1',
        unavailable && 'opacity-60',
      )}
    >
      <div className="order-2 relative size-28 shrink-0 md:order-1 md:size-auto">
        <ItemImage
          src={product.imageUrl}
          visual={product.visual}
          alt=""
          art="bleed"
          className={cn('size-full rounded-[calc(var(--radius)-6px)] md:aspect-[4/3] md:h-auto md:w-full', !sticker && 'md:shadow-card md:group-hover:shadow-pop md:transition-shadow md:duration-300')}
        />
        <button
          type="button"
          onClick={add}
          disabled={unavailable}
          aria-label={`${dict.hero.add} ${name}`}
          className="absolute -bottom-2 -right-2 z-10 grid size-11 place-items-center rounded-full bg-accent text-accent-fg shadow-pop transition hover:brightness-110 active:scale-90 disabled:opacity-0 md:bottom-3 md:right-3"
        >
          <Plus className="size-5" strokeWidth={2.6} aria-hidden />
        </button>
      </div>
      <div className="order-1 flex min-w-0 flex-1 flex-col py-0.5 md:order-2 md:px-1.5 md:pt-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="heading text-[1.1rem] leading-snug md:text-xl">
            <button type="button" onClick={open} disabled={unavailable} className="text-left outline-offset-4 after:absolute after:inset-0 after:content-[''] disabled:cursor-not-allowed">
              {name}
            </button>
          </h3>
          <span className="hidden shrink-0 pt-0.5 text-lg font-bold tabular-nums md:block">{price}</span>
        </div>
        {description && <p className="mt-1 line-clamp-2 text-[14px] leading-snug text-muted md:mt-1.5">{description}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-2.5">
          <span className="text-[16px] font-bold tabular-nums md:hidden">{price}</span>
          {badges}
        </div>
        <AllergenLine product={product} className="mt-1.5" />
      </div>
    </article>
  );
}
