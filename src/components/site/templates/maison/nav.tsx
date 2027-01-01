'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { locales, type Locale } from '@/i18n/config';
import { getDesignDict } from '@/i18n/design';
import { cn } from '@/lib/utils';
import { useSite } from '../../site-context';
import { Logo } from './logo';
import { OrderButton } from './order-buttons';
import { SiteLink } from './site-link';

/**
 * Pilule flottante : nom (ou logo) de la marque, liens vers les sections, bouton « Commander », panier, langue.
 * Sur mobile : panier + menu (la liste des liens s'ouvre sous la pilule). Même barre sur toutes les pages du site.
 */
export function MaisonNav({ hasStory }: { hasStory: boolean }) {
  const { tenant, dict, locale, count, hydrated, openCart, bump } = useSite();
  const t = getDesignDict(locale).maison.nav;
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [raised, setRaised] = useState(false);

  useEffect(() => {
    const onScroll = () => setRaised(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const links = [
    { id: 'menu', label: t.menu },
    ...(hasStory ? [{ id: 'histoire', label: t.story }] : []),
    { id: 'infos', label: t.info },
  ];
  const localePath = (target: Locale) => pathname.replace(/^\/(fr|en)(?=\/|$)/, `/${target}`);

  return (
    <header className="sticky top-0 z-50 h-0 px-3 pt-3 md:px-6 md:pt-4">
      <div className="relative mx-auto max-w-6xl">
        <div
          className={cn(
            'mz-nav flex h-14 items-center justify-between gap-2 rounded-btn border border-white/50 bg-surface/95 pl-4 pr-1.5 backdrop-blur-xl transition-shadow duration-300 md:h-[3.75rem] md:pl-5',
            raised ? 'shadow-pop' : 'shadow-card',
          )}
        >
          <SiteLink label={`${tenant.name} — ${t.home}`} onClick={() => setOpen(false)} className="flex min-w-0 shrink items-center gap-2.5 rounded-full py-1">
            {tenant.logoUrl && <Logo name={tenant.name} url={tenant.logoUrl} className="size-9 rounded-full" />}
            <span className="heading truncate text-xl leading-none md:text-2xl">{tenant.name}</span>
          </SiteLink>

          <nav aria-label={t.main} className="hidden items-center gap-0.5 min-[1100px]:flex">
            {links.map((l) => (
              <SiteLink key={l.id} path={`#${l.id}`} className="whitespace-nowrap rounded-full px-3.5 py-2 text-[14px] font-semibold text-ink/80 transition hover:bg-ink/[0.06] hover:text-ink">
                {l.label}
              </SiteLink>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <div role="group" aria-label={dict.nav.language} className="hidden items-center rounded-full p-0.5 text-xs font-bold md:flex">
              {locales.map((l) => (
                <Link
                  key={l}
                  href={localePath(l)}
                  hrefLang={l}
                  aria-current={l === locale ? 'true' : undefined}
                  className={cn('grid min-h-9 min-w-9 place-items-center rounded-full px-1.5 uppercase transition-colors', l === locale ? 'bg-ink text-bg' : 'text-muted hover:text-ink')}
                >
                  {l}
                </Link>
              ))}
            </div>
            <OrderButton className="!hidden !min-h-11 !px-5 !text-[14px] sm:!inline-flex">{dict.nav.order}</OrderButton>
            <button
              key={bump}
              type="button"
              data-cart-target
              onClick={openCart}
              aria-label={`${dict.nav.cart} (${hydrated ? count : 0})`}
              className={cn('relative grid size-11 place-items-center rounded-full border border-ink/15 bg-surface text-ink transition hover:border-ink/40', bump > 0 && 'anim-pop')}
            >
              <ShoppingBag className="size-[18px]" aria-hidden />
              {hydrated && count > 0 && (
                <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-extrabold leading-5 text-accent-fg ring-2 ring-surface">{count}</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls="maison-menu"
              aria-label={open ? t.close : t.open}
              className="grid size-11 place-items-center rounded-full bg-ink text-bg transition active:scale-95 min-[1100px]:hidden"
            >
              {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
            </button>
          </div>
        </div>

        {open && (
          <div id="maison-menu" className="anim-sheet absolute inset-x-0 top-[calc(100%+0.5rem)] rounded-[var(--r-sheet)] border border-white/50 bg-surface/95 p-3 shadow-pop backdrop-blur-xl min-[1100px]:hidden">
            <nav aria-label={t.main} className="flex flex-col">
              {links.map((l) => (
                <SiteLink
                  key={l.id}
                  path={`#${l.id}`}
                  onClick={() => setOpen(false)}
                  className="heading rounded-2xl px-4 py-3.5 text-2xl transition hover:bg-ink/[0.05]"
                >
                  {l.label}
                </SiteLink>
              ))}
            </nav>
            <div className="mt-2 flex items-center gap-2 border-t border-line p-2 pt-4">
              <div onClick={() => setOpen(false)} className="flex-1">
                <OrderButton className="w-full">{dict.nav.order}</OrderButton>
              </div>
              <div role="group" aria-label={dict.nav.language} className="flex items-center rounded-full border border-line p-0.5 text-xs font-bold">
                {locales.map((l) => (
                  <Link
                    key={l}
                    href={localePath(l)}
                    hrefLang={l}
                    aria-current={l === locale ? 'true' : undefined}
                    className={cn('grid min-h-10 min-w-10 place-items-center rounded-full uppercase', l === locale ? 'bg-ink text-bg' : 'text-muted')}
                  >
                    {l}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
