'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { locales, type Locale } from '@/i18n/config';
import { cn } from '@/lib/utils';
import { buttonClasses } from '@/components/ui/button';
import { OrderCta } from './order-cta';
import { useSite } from './site-context';

export function SiteHeader() {
  const { tenant, dict, locale, count, hydrated, openCart, href, bump } = useSite();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const localePath = (target: Locale) => pathname.replace(/^\/(fr|en)(?=\/|$)/, `/${target}`);

  const links = [
    { label: dict.nav.menu, to: href('#menu') },
    { label: dict.nav.engagements, to: href('#engagements') },
    { label: dict.nav.info, to: href('#infos') },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 md:px-6">
        <Link href={href()} className="flex min-w-0 items-center gap-2.5" aria-label={tenant.name}>
          {tenant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo servi par le stockage du snack
            <img src={tenant.logoUrl} alt="" className="size-9 rounded-[calc(var(--radius)*0.6)] object-cover" />
          ) : (
            <span className="heading grid size-9 shrink-0 place-items-center rounded-[calc(var(--radius)*0.6)] bg-accent text-lg text-accent-fg">
              {tenant.name.slice(0, 1)}
            </span>
          )}
          <span className="heading truncate text-xl">{tenant.name}</span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Navigation">
          {links.map((l) => (
            <Link key={l.to} href={l.to} className="rounded-full px-3.5 py-2 text-[15px] font-semibold text-ink/80 transition hover:bg-ink/[0.06] hover:text-ink">
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-full border border-line bg-surface p-0.5 text-xs font-bold" role="group" aria-label={dict.nav.language}>
            {locales.map((l) => (
              <Link
                key={l}
                href={localePath(l)}
                hrefLang={l}
                aria-current={l === locale ? 'true' : undefined}
                className={cn(
                  'rounded-full px-2.5 py-1.5 uppercase transition',
                  l === locale ? 'bg-ink text-bg' : 'text-muted hover:text-ink',
                )}
              >
                {l}
              </Link>
            ))}
          </div>

          <button
            key={bump}
            type="button"
            data-cart-target
            onClick={openCart}
            aria-label={`${dict.nav.cart} (${hydrated ? count : 0})`}
            className={cn(
              'relative grid size-11 place-items-center rounded-full border border-line bg-surface transition hover:border-ink/30',
              bump > 0 && 'anim-pop',
            )}
          >
            <ShoppingBag className="size-5" aria-hidden />
            {hydrated && count > 0 && (
              <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-extrabold leading-5 text-accent-fg">
                {count}
              </span>
            )}
          </button>

          <OrderCta className={cn(buttonClasses('primary', 'md'), 'max-md:hidden')}>{dict.nav.order}</OrderCta>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label="Menu"
            className="grid size-11 place-items-center rounded-full transition hover:bg-ink/[0.06] md:hidden"
          >
            {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
          </button>
        </div>
      </div>

      {open && (
        <nav className="anim-fade border-t border-line bg-bg px-4 py-2 md:hidden" aria-label="Navigation mobile">
          {links.map((l) => (
            <Link key={l.to} href={l.to} onClick={() => setOpen(false)} className="block rounded-[10px] px-3 py-3 text-base font-semibold hover:bg-ink/[0.05]">
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
