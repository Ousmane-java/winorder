'use client';

import Link from 'next/link';
import { ShoppingBag, Pencil, AlertCircle } from 'lucide-react';
import { fmt } from '@/i18n/dictionaries';
import { loc } from '@/i18n/config';
import { summarizeLine } from '@/lib/catalog/summary';
import { cn, formatPrice } from '@/lib/utils';
import { Badge } from '@/components/ui/field';
import { Button, buttonClasses } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { Stepper } from '@/components/ui/stepper';
import { OptionStack, ProductThumb, lineOptions } from './line-art';
import { CartMessage } from './cart-message';
import { useSite } from './site-context';

/** Le panier en fenêtre latérale (mobile, tablette) ; sur grand écran, l'accueil affiche le même contenu en colonne (CartPanel). */
export function CartDrawer() {
  const { cartOpen, closeCart, dict } = useSite();
  return (
    <Sheet open={cartOpen} onClose={closeCart} label={dict.cart.title} variant="right" closeLabel={dict.product.close}>
      <CartView />
    </Sheet>
  );
}

/** Contenu du panier (lignes, total, bouton Commander), partagé entre la fenêtre latérale et la colonne de l'accueil. */
export function CartView({ panel = false }: { panel?: boolean }) {
  const {
    closeCart, lines, count, invalidCount, subtotalCents, locale, dict, catalog, tenant,
    setQuantity, removeLine, openProduct, href, notice, dismissNotice, mode, openChooser, orderingBlocked,
  } = useSite();

  const belowMin = tenant.minOrderCents > 0 && subtotalCents < tenant.minOrderCents;

  return (
    <>
      <header className={cn('border-b border-line px-5 py-4', !panel && 'pr-16')}>
        <h2 className="heading text-2xl leading-none">{dict.cart.title}</h2>
        {count > 0 && (
          <p className="mt-1 text-sm text-muted">
            {fmt(count > 1 ? dict.cart.itemsPlural : dict.cart.items, { n: count })}
          </p>
        )}
      </header>

      <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">
        {notice === 'removed' && (
          <div className="mb-4 flex items-start gap-2 rounded-card border border-warn/30 bg-warn-soft p-3 text-sm text-warn">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p className="flex-1">{dict.cart.unavailable}</p>
            <button type="button" onClick={dismissNotice} className="font-semibold underline-offset-2 hover:underline">OK</button>
          </div>
        )}

        {lines.length === 0 ? (
          <div className="grid place-items-center gap-3 py-16 text-center">
            <span className="grid size-16 place-items-center rounded-full bg-accent-soft text-accent-ink">
              <ShoppingBag className="size-7" aria-hidden />
            </span>
            <p className="heading text-xl">{dict.cart.empty}</p>
            <p className="max-w-64 text-sm text-muted">{dict.cart.emptyHint}</p>
            {!panel && (
              <Button variant="secondary" onClick={closeCart} className="mt-2">
                {dict.cart.keepShopping}
              </Button>
            )}
          </div>
        ) : (
          <ul className="space-y-3">
            {lines.map((line) => {
              const summary = summarizeLine(catalog, line.config, locale);
              return (
                <li key={line.id} className="anim-rise rounded-card border border-line bg-surface p-4">
                  <div className="flex items-start gap-3">
                    <ProductThumb product={line.product} className="size-16 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-[16px] font-bold leading-tight">{loc(line.product.name, locale)}</p>
                        <p className="shrink-0 text-[16px] font-bold tabular-nums">{formatPrice(line.priced.lineCents, locale)}</p>
                      </div>
                      {line.config.isMenu && <Badge tone="accent" className="mt-1.5">{dict.cart.menu}</Badge>}
                      {line.invalid && (
                        <p className="mt-1.5 rounded-[8px] bg-danger-soft px-2.5 py-1.5 text-sm font-semibold text-danger">
                          {dict.cart.fix} · {dict.cart.fixHint}
                        </p>
                      )}
                      <div className="mt-2">
                        <OptionStack options={lineOptions(catalog, line.config)} locale={locale} />
                      </div>
                    </div>
                  </div>

                  {(summary.groups.length > 0 || summary.removed.length > 0 || line.config.note) && (
                    <ul className="mt-2 space-y-0.5 text-sm text-muted">
                      {summary.groups.map((g) => (
                        <li key={g.group}>
                          <span className="font-semibold text-ink/80">{g.group}</span> · {g.value}
                        </li>
                      ))}
                      {summary.removed.length > 0 && (
                        <li className="font-medium text-danger">
                          {summary.removed.map((r) => fmt(dict.product.without, { name: r })).join(' · ')}
                        </li>
                      )}
                      {line.config.note && <li className="italic">« {line.config.note} »</li>}
                    </ul>
                  )}

                  <div className="mt-3 flex items-center justify-between">
                    <Stepper
                      compact
                      removeAtMin
                      value={line.config.quantity}
                      label={dict.product.quantity}
                      onChange={(v) => (v < 1 ? removeLine(line.id) : setQuantity(line.id, v))}
                    />
                    <button
                      type="button"
                      onClick={() => openProduct(line.product.id, line.id)}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-accent-ink transition hover:bg-accent-soft"
                    >
                      <Pencil className="size-3.5" aria-hidden />
                      {dict.cart.edit}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {lines.length > 0 && (
        <footer className="space-y-3 border-t border-line bg-surface px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {mode && (
            <div className="flex items-center justify-between gap-3 rounded-[10px] bg-bg px-3.5 py-2.5 text-sm">
              <span>
                <span className="text-muted">{dict.mode.current} :</span>{' '}
                <strong className="font-bold">{mode === 'dine_in' ? dict.mode.dineIn : dict.mode.takeaway}</strong>
              </span>
              <button type="button" onClick={openChooser} className="rounded-full border border-line px-3 py-1 font-bold text-accent-ink transition hover:border-accent">
                {dict.mode.change}
              </button>
            </div>
          )}
          <CartMessage />
          <div className="flex items-baseline justify-between">
            <span className="text-[15px] font-semibold text-muted">{dict.cart.total}</span>
            <span className="heading text-3xl tabular-nums">{formatPrice(subtotalCents, locale)}</span>
          </div>
          {belowMin && (
            <p className="rounded-[10px] bg-warn-soft px-3 py-2 text-sm font-medium text-warn">
              {fmt(dict.cart.min, { price: formatPrice(tenant.minOrderCents, locale) })}
            </p>
          )}
          {orderingBlocked && (
            <p className="rounded-[10px] bg-warn-soft px-3 py-2 text-sm font-medium text-warn">{dict.blocked.whyNot}</p>
          )}
          {invalidCount > 0 && (
            <p className="rounded-[10px] bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{dict.cart.fixHint}</p>
          )}
          {belowMin || orderingBlocked || invalidCount > 0 ? (
            <span className={cn(buttonClasses('primary', 'lg', true), 'pointer-events-none opacity-45')} aria-disabled>
              {dict.cart.checkout}
            </span>
          ) : (
            <Link href={href('/checkout')} onClick={closeCart} className={buttonClasses('primary', 'lg', true)}>
              {dict.cart.checkout} · {formatPrice(subtotalCents, locale)}
            </Link>
          )}
          {!panel && (
            <button type="button" onClick={closeCart} className="min-h-11 w-full text-center text-sm font-semibold text-muted underline-offset-4 hover:underline">
              {dict.cart.keepShopping}
            </button>
          )}
        </footer>
      )}
    </>
  );
}
