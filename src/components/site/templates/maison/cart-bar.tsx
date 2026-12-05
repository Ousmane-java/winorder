'use client';

import { usePathname } from 'next/navigation';
import { ShoppingBag } from 'lucide-react';
import { fmt } from '@/i18n/dictionaries';
import { cn, formatPrice } from '@/lib/utils';
import { ProductThumb } from '../../line-art';
import { useSite } from '../../site-context';

/**
 * Barre de panier flottante (mobile et tablette) : le panier est toujours à un tap, avec le total.
 * Sur ordinateur, le panier est le bouton de la barre du haut (la barre du bas n'existe pas) ; le message de confirmation reste.
 */
export function MaisonCartBar() {
  const { hydrated, count, subtotalCents, lines, cartOpen, productView, openCart, locale, dict, toast, bump } = useSite();
  const pathname = usePathname();
  // la caisse et le suivi ont leur propre bouton : pas de barre de panier en plus
  const onOrderPage = /\/(checkout|order)(\/|$)/.test(pathname);
  const visible = hydrated && count > 0 && !cartOpen && !productView && !onOrderPage;

  return (
    <>
      {toast && !productView && (
        <div
          role="status"
          className={cn(
            'anim-sheet pointer-events-none fixed inset-x-0 z-40 mx-auto w-fit max-w-[90vw] rounded-full bg-ink px-5 py-3 text-sm font-semibold text-bg shadow-pop',
            visible ? 'bottom-24 lg:bottom-6' : 'bottom-6',
          )}
        >
          {toast}
        </div>
      )}
      {visible && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-6 [background:linear-gradient(to_top,var(--c-bg)_30%,transparent)] lg:hidden">
          <button
            key={bump}
            type="button"
            onClick={openCart}
            className="anim-pop mx-auto flex min-h-14 w-full max-w-xl items-center justify-between gap-3 rounded-full bg-accent py-3 pl-5 pr-6 text-accent-fg shadow-pop transition active:scale-[0.99]"
          >
            <span className="flex min-w-0 items-center gap-2.5 font-extrabold">
              <span className="relative hidden shrink-0 items-center -space-x-2 min-[390px]:flex" aria-hidden>
                {lines.slice(-2).map((l) => (
                  <ProductThumb key={l.id} product={l.product} className="anim-token-in size-8 !rounded-full ring-2 ring-accent" />
                ))}
                {lines.length === 0 && <ShoppingBag className="size-5" />}
              </span>
              <span className="truncate max-[389px]:hidden">{dict.cart.viewCart}</span>
              <span className="whitespace-nowrap rounded-full bg-accent-fg/20 px-2.5 py-0.5 text-sm tabular-nums">{fmt(count > 1 ? dict.cart.itemsPlural : dict.cart.items, { n: count })}</span>
            </span>
            <span className="shrink-0 text-[17px] font-extrabold tabular-nums">{formatPrice(subtotalCents, locale)}</span>
          </button>
        </div>
      )}
    </>
  );
}
