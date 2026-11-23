'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { loc, type Locale } from '@/i18n/config';
import type { CatalogCategory, CatalogProduct } from '@/lib/catalog/types';
import { cn } from '@/lib/utils';
import { ItemImage } from './item-image';
import { ModeChip } from './order-cta';
import { ProductCard } from './product-card';
import { useSite } from './site-context';

/** "Les plus commandés" : accès direct aux produits phares, juste sous le héros. */
export function PopularStrip() {
  const { catalog, dict } = useSite();
  const featured = catalog.products.filter((p) => p.isFeatured && p.isAvailable && p.orderable).slice(0, 4);
  if (featured.length === 0) return null;
  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-10 md:px-6 md:pt-14" aria-labelledby="popular-title">
      <h2 id="popular-title" className="heading mb-4 text-2xl md:text-3xl">
        {dict.hero.popular}
      </h2>
      <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
        {featured.map((p) => (
          <ProductCard key={p.id} product={p} variant="compact" />
        ))}
      </div>
    </section>
  );
}

type Section = { cat: CatalogCategory; products: CatalogProduct[] };

export function MenuSection({ variant }: { variant: 'grid' | 'list' }) {
  const { catalog, locale, dict } = useSite();

  const sections = useMemo<Section[]>(
    () =>
      catalog.categories
        .map((cat) => ({ cat, products: catalog.products.filter((p) => p.categoryId === cat.id) }))
        .filter((s) => s.products.length > 0),
    [catalog],
  );

  if (sections.length === 0) {
    return (
      <section id="menu" className="mx-auto max-w-6xl px-4 py-16 text-center text-muted md:px-6">
        {dict.menu.empty}
      </section>
    );
  }

  return (
    <section id="menu" aria-label={dict.menu.title} className="scroll-mt-16">
      <ModeChip />
      <CategoryTabs sections={sections} locale={locale} />
      <SectionList sections={sections} variant={variant} locale={locale} />
    </section>
  );
}

/**
 * Barre des catégories. L'état « catégorie visible » vit ICI, pas dans toute la carte :
 * quand on change de catégorie en défilant, seule cette barre se met à jour (aucun à-coup à l'écran).
 */
function CategoryTabs({ sections, locale }: { sections: Section[]; locale: Locale }) {
  const [active, setActive] = useState<string | null>(sections[0]?.cat.id ?? null);
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const els = sections.map((s) => document.getElementById(`cat-${s.cat.id}`)).filter(Boolean) as HTMLElement[];
    if (els.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id.replace('cat-', ''));
      },
      { rootMargin: '-140px 0px -65% 0px', threshold: 0 },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [sections]);

  // Recentre l'onglet actif DANS la barre, uniquement en horizontal. Jamais de scrollIntoView :
  // il fait défiler aussi la page et coupe le défilement de l'utilisateur (c'était l'à-coup).
  useEffect(() => {
    const bar = tabsRef.current;
    const tab = bar?.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    if (!bar || !tab) return;
    const b = bar.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    const delta = t.left - b.left - (b.width - t.width) / 2;
    if (Math.abs(delta) > 4) bar.scrollBy({ left: delta, behavior: 'smooth' });
  }, [active]);

  return (
    <div className="sticky top-16 z-30 border-b border-line bg-bg">
      <div ref={tabsRef} className="no-scrollbar mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 py-3 md:px-6" role="tablist">
        {sections.map(({ cat }) => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            data-tab={cat.id}
            aria-selected={active === cat.id}
            onClick={() => {
              setActive(cat.id);
              document.getElementById(`cat-${cat.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className={cn(
              'flex shrink-0 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-4 text-[15px] font-bold transition-colors',
              active === cat.id ? 'border-accent bg-accent text-accent-fg shadow-sm' : 'border-line bg-surface text-ink/80 hover:border-ink/30',
            )}
          >
            <ItemImage src={cat.imageUrl} visual={cat.visual} className="size-8 rounded-full" />
            {loc(cat.name, locale)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** La carte elle-même : ne se redessine jamais quand la catégorie visible change. */
const SectionList = memo(function SectionList({ sections, variant, locale }: { sections: Section[]; variant: 'grid' | 'list'; locale: Locale }) {
  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-10 md:px-6 md:py-14">
      {sections.map(({ cat, products }) => (
        <div key={cat.id} id={`cat-${cat.id}`} className="scroll-mt-32">
          <div className="mb-5 flex items-center gap-3">
            <ItemImage src={cat.imageUrl} visual={cat.visual} className="size-12 rounded-full shadow-sm ring-2 ring-surface" />
            <h2 className="heading text-3xl md:text-4xl">{loc(cat.name, locale)}</h2>
          </div>
          {variant === 'list' ? (
            <div className="grid gap-x-10 md:grid-cols-2">
              {products.map((p) => (
                <ProductCard key={p.id} product={p} variant="list" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
              {products.map((p) => (
                <ProductCard key={p.id} product={p} variant="grid" />
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
});
