'use client';

import { useRef } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { loc } from '@/i18n/config';
import { getDesignDict } from '@/i18n/design';
import type { CatalogProduct } from '@/lib/catalog/types';
import { cn, formatPrice } from '@/lib/utils';
import { ItemImage } from '../../item-image';
import { useSite } from '../../site-context';
import { useProductActions } from './product-card';
import { SectionHead } from './ui';

/** « Nos incontournables » : carrousel de grandes photos (produits mis en avant par le snack). Masqué s'il y en a moins de trois. */
export function Featured({ products }: { products: CatalogProduct[] }) {
  const { locale, href } = useSite();
  const t = getDesignDict(locale).maison;
  const track = useRef<HTMLUListElement>(null);
  if (products.length < 3) return null;

  const scroll = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(280, el.clientWidth * 0.8), behavior: 'smooth' });
  };

  return (
    <section aria-labelledby="featured-title" className="overflow-hidden pb-24 md:pb-32">
      <div className="mx-auto max-w-6xl px-5 md:px-6">
        <div className="mz-rv">
          <SectionHead id="featured-title" eyebrow={t.featured.eyebrow} title={t.featured.title} text={t.featured.text}>
            <div className="flex items-center gap-2">
              <a href={href('#menu')} className="mr-2 hidden min-h-11 items-center gap-2 rounded-full border border-ink/25 px-5 text-sm font-bold transition hover:border-ink sm:inline-flex">
                {t.featured.seeAll}
                <ArrowRight className="size-4" aria-hidden />
              </a>
              {([-1, 1] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => scroll(dir)}
                  aria-label={dir < 0 ? t.featured.prev : t.featured.next}
                  className="hidden size-11 place-items-center rounded-full border border-ink/25 transition hover:border-ink hover:bg-ink hover:text-bg md:grid"
                >
                  {dir < 0 ? <ChevronLeft className="size-5" aria-hidden /> : <ChevronRight className="size-5" aria-hidden />}
                </button>
              ))}
            </div>
          </SectionHead>
        </div>
      </div>
      <ul
        ref={track}
        className="mz-snap mz-rv no-scrollbar mt-10 flex gap-4 overflow-x-auto px-5 pb-6 md:mt-14 md:gap-6 md:px-[max(1.5rem,calc((100vw-72rem)/2+1.5rem))]"
        style={{ '--d': '100ms', scrollPaddingInline: '1.25rem' } as React.CSSProperties}
      >
        {products.map((p) => (
          <li key={p.id} className="w-[74vw] max-w-[22rem] shrink-0 sm:w-[19rem] md:w-[21rem]">
            <FeaturedCard product={p} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function FeaturedCard({ product }: { product: CatalogProduct }) {
  const { locale, dict } = useSite();
  const { unavailable, open, add } = useProductActions(product);
  const name = loc(product.name, locale);
  return (
    <article className={cn('group relative overflow-hidden rounded-[var(--radius)] shadow-card transition duration-300 hover:shadow-pop', unavailable && 'opacity-60')}>
      <ItemImage src={product.imageUrl} visual={product.visual} alt="" art="bleed" className="aspect-[4/5] w-full transition-transform duration-700 ease-out group-hover:scale-[1.04]" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 p-5 pr-[4.5rem] text-white">
        <h3 className="heading text-2xl leading-tight">
          <button type="button" onClick={open} disabled={unavailable} className="text-left outline-offset-4 after:absolute after:inset-0 after:content-[''] disabled:cursor-not-allowed">
            {name}
          </button>
        </h3>
        <p className="mt-1 text-[15px] font-semibold text-white/90">{formatPrice(product.priceCents, locale)}</p>
      </div>
      <button
        type="button"
        onClick={add}
        disabled={unavailable}
        aria-label={`${dict.hero.add} ${name}`}
        className="absolute bottom-4 right-4 z-10 grid size-12 place-items-center rounded-full bg-accent text-accent-fg shadow-pop transition hover:brightness-110 active:scale-90 disabled:opacity-0"
      >
        <Plus className="size-5" strokeWidth={2.6} aria-hidden />
      </button>
    </article>
  );
}
