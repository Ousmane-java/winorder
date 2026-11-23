'use client';

import { ShoppingBag } from 'lucide-react';
import { fmt } from '@/i18n/dictionaries';
import { cn, formatPrice } from '@/lib/utils';
import { ProductThumb } from './line-art';
import { useSite } from './site-context';

/** Barre fixe en bas de l'écran (mobile) : le panier est toujours à un tap. + petit message de confirmation. */
export function StickyCartBar() {
  const { hydrated, count, subtotalCents, lines, cartOpen, productView, openCart, locale, dict, toast, bump } = useSite();
  const visible = hydrated && count > 0 && !cartOpen && !productView;

  return (
    <>
      {toast && !productView && (
        <div
          role="status"
          className={cn(
            'anim-sheet pointer-events-none fixed inset-x-0 z-40 mx-auto w-fit max-w-[90vw] rounded-full bg-ink px-4 py-2 text-sm font-semibold text-bg shadow-lg',
            visible ? 'bottom-24' : 'bottom-6',
          )}
        >
          {toast}
        </div>
      )}
      {visible && (
        <div className="fixed inset-x-0 bottom-0 z-40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
          <button
            key={bump}
            type="button"
            onClick={openCart}
            className="anim-pop flex w-full items-center justify-between gap-3 rounded-btn bg-accent px-5 py-4 text-accent-fg shadow-xl active:scale-[0.99]"
          >
            <span className="flex items-center gap-3 font-bold">
              <span className="relative flex items-center -space-x-2">
                {lines.slice(-3).map((l) => (
                  <ProductThumb key={l.id} product={l.product} className="anim-token-in size-8 !rounded-full ring-2 ring-accent" />
                ))}
                {lines.length === 0 && <ShoppingBag className="size-5" aria-hidden />}
              </span>
              {dict.cart.viewCart}
              <span className="rounded-full bg-accent-fg/20 px-2 py-0.5 text-sm tabular-nums">
                {fmt(count > 1 ? dict.cart.itemsPlural : dict.cart.items, { n: count })}
              </span>
            </span>
            <span className="text-lg font-extrabold tabular-nums">{formatPrice(subtotalCents, locale)}</span>
          </button>
        </div>
      )}
    </>
  );
}
