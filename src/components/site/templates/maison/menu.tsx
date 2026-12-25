'use client';

import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Check, ChevronDown, Search, SearchX, ShieldAlert, UtensilsCrossed, X } from 'lucide-react';
import { fmt } from '@/i18n/dictionaries';
import { getDesignDict } from '@/i18n/design';
import { loc } from '@/i18n/config';
import type { CatalogCategory, CatalogProduct } from '@/lib/catalog/types';
import { ALLERGEN_KEYS, allergenFilterStore, allergensKnown, containsExcluded, type AllergenKey } from '@/lib/design/allergens';
import { matchesQuery } from '@/lib/design/search';
import { TEMPLATES } from '@/lib/design/templates';
import { cn } from '@/lib/utils';
import { RecentOrders } from '../../recent-orders';
import { useSite } from '../../site-context';
import { useDesign } from '../shared/use-design';
import { ModeSwitch } from './mode-switch';
import { MaisonProductCard } from './product-card';
import { SectionHead } from './ui';

type Section = { id: string; title: string; products: CatalogProduct[] };
const EMPTY_FILTER: AllergenKey[] = [];

/**
 * « La carte » : recherche, filtre d'allergènes, onglets de catégories collants, puis les plats par catégorie.
 * Pas de colonne latérale ni de panier permanent : le panier s'ouvre en tiroir (barre du haut ou barre flottante).
 */
export function MaisonMenu() {
  const { catalog, locale, dict, tenant, hydrated } = useSite();
  const d = useDesign();
  const t = getDesignDict(locale).maison;
  const listLayout = TEMPLATES[tenant.template].variants.card === 'menu';
  const [query, setQuery] = useState('');
  const [panelOpen, setPanelOpen] = useState(false);
  const excluded = useSyncExternalStore(
    allergenFilterStore.subscribe,
    () => allergenFilterStore.get(tenant.slug),
    () => EMPTY_FILTER,
  );

  const visible = useMemo(() => catalog.products.filter((p) => !containsExcluded(p, excluded)), [catalog, excluded]);
  const hiddenCount = catalog.products.length - visible.length;
  const unknownCount = excluded.length > 0 ? catalog.products.filter((p) => !allergensKnown(p)).length : 0;

  const sections = useMemo<Section[]>(() => {
    const out: Section[] = [];
    for (const cat of catalog.categories as CatalogCategory[]) {
      const products = visible.filter((p) => p.categoryId === cat.id);
      if (products.length > 0) out.push({ id: cat.id, title: loc(cat.name, locale), products });
    }
    return out;
  }, [visible, catalog.categories, locale]);

  const searching = query.trim().length > 0;
  const results = useMemo(
    () => (searching ? visible.filter((p) => matchesQuery(p, catalog.categories.find((c) => c.id === p.categoryId), query)) : []),
    [searching, visible, catalog.categories, query],
  );

  const toggle = (key: AllergenKey) =>
    allergenFilterStore.update(tenant.slug, (prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : ALLERGEN_KEYS.filter((k) => k === key || prev.includes(k))));
  const clearFilter = () => allergenFilterStore.update(tenant.slug, (prev) => (prev.length === 0 ? prev : EMPTY_FILTER));
  const count = hydrated ? excluded.length : 0;
  const grid = listLayout ? 'grid grid-cols-[minmax(0,1fr)] gap-x-12 md:grid-cols-2' : 'grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-2 md:gap-x-6 md:gap-y-10 lg:grid-cols-3';

  if (catalog.products.length === 0) {
    return (
      <section id="menu" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-24 md:px-6">
        <div className="grid place-items-center gap-3 rounded-sheet border border-dashed border-line bg-surface px-6 py-16 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-accent-soft text-accent-ink">
            <UtensilsCrossed className="size-6" aria-hidden />
          </span>
          <h2 className="heading text-3xl">{d.states.emptyMenuTitle}</h2>
          <p className="max-w-sm text-muted">{d.states.emptyMenuText}</p>
        </div>
      </section>
    );
  }

  return (
    <section id="menu" aria-labelledby="menu-title" className="scroll-mt-24 pb-24 md:pb-32">
      <div className="mx-auto max-w-6xl px-5 md:px-6">
        <div className="mz-rv">
          <SectionHead id="menu-title" eyebrow={t.menu.eyebrow} title={t.menu.title} text={t.menu.text}>
            <ModeSwitch />
          </SectionHead>
        </div>
      </div>

      <RecentOrders />

      <div className="mx-auto mt-10 max-w-6xl px-5 md:px-6">
        <div className="flex items-center gap-2.5">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-5 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
              placeholder={dict.menu.searchPlaceholder}
              aria-label={dict.menu.searchLabel}
              enterKeyHint="search"
              autoComplete="off"
              className="h-13 w-full rounded-full border border-ink/15 bg-surface pl-13 pr-12 text-base placeholder:text-muted focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label={dict.menu.searchClear} className="absolute right-1.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted transition hover:text-ink">
                <X className="size-4" aria-hidden />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            aria-expanded={panelOpen}
            aria-controls="allergen-panel"
            className={cn(
              'relative inline-flex h-[3.25rem] shrink-0 items-center gap-2 rounded-full border px-5 text-sm font-bold transition active:scale-[0.98]',
              count > 0 ? 'border-warn/50 bg-warn-soft text-warn' : 'border-ink/15 bg-surface text-ink hover:border-ink/40',
            )}
          >
            <ShieldAlert className="size-[18px]" aria-hidden />
            <span className="hidden sm:inline">{d.allergens.filterButton}</span>
            {count > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-warn px-1 text-[11px] font-extrabold leading-5 text-white">{count}</span>}
            <ChevronDown className={cn('size-4 transition-transform', panelOpen && 'rotate-180')} aria-hidden />
            <span className="sr-only sm:hidden">{d.allergens.filterButton}</span>
          </button>
        </div>

        {panelOpen && (
          <div id="allergen-panel" role="group" aria-label={d.allergens.filterTitle} className="anim-fade mt-3 rounded-[var(--radius)] border border-line bg-surface p-5 shadow-card">
            <p className="text-sm font-bold">{d.allergens.filterTitle}</p>
            <p className="mt-0.5 text-[13px] leading-snug text-muted">{d.allergens.filterHint}</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {ALLERGEN_KEYS.map((key) => {
                const on = excluded.includes(key);
                return (
                  <li key={key}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(key)}
                      className={cn(
                        'inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 px-4 text-sm font-semibold transition active:scale-95',
                        on ? 'border-warn bg-warn-soft text-warn' : 'border-line bg-bg text-ink hover:border-ink/30',
                      )}
                    >
                      {on && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
                      {dict.allergens[key] ?? key}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="text-xs leading-snug text-muted">{d.allergens.filterNote}</p>
              <div className="flex items-center gap-3 text-sm font-semibold">
                {count > 0 && (
                  <button type="button" onClick={clearFilter} className="min-h-11 text-accent-ink underline underline-offset-4">
                    {d.allergens.filterClear}
                  </button>
                )}
                <Link href={`/${locale}/${tenant.slug}/allergenes`} className="inline-flex min-h-11 items-center text-ink underline underline-offset-4">
                  {d.allergens.seeSheet}
                </Link>
              </div>
            </div>
          </div>
        )}

        {hydrated && hiddenCount > 0 && (
          <p role="status" className="mt-3 flex items-center gap-2 rounded-2xl bg-warn-soft px-4 py-3 text-[13px] font-semibold text-warn">
            <ShieldAlert className="size-4 shrink-0" aria-hidden />
            {fmt(hiddenCount > 1 ? d.menu.filteredOutPlural : d.menu.filteredOut, { n: hiddenCount })}
            {unknownCount > 0 && ` ${fmt(d.menu.filteredUnknown, { n: unknownCount })}`}
            <button type="button" onClick={clearFilter} className="ml-auto min-h-8 underline underline-offset-4">
              {d.allergens.filterClear}
            </button>
          </p>
        )}
      </div>

      {!searching && sections.length > 0 && <CategoryTabs sections={sections} />}

      <div className="mx-auto max-w-6xl px-5 md:px-6">
        {searching ? (
          <div className="pt-8" aria-live="polite">
            {results.length === 0 ? (
              <EmptyState
                icon={<SearchX className="size-6" aria-hidden />}
                title={fmt(dict.menu.noResults, { q: query.trim() })}
                text={dict.menu.noResultsHint}
                action={dict.menu.seeAll}
                onAction={() => setQuery('')}
              />
            ) : (
              <>
                <p className="mb-5 text-sm font-semibold text-muted">{fmt(results.length > 1 ? dict.menu.resultsPlural : dict.menu.results, { n: results.length })}</p>
                <div className={grid}>
                  {results.map((p) => (
                    <MaisonProductCard key={p.id} product={p} />
                  ))}
                </div>
              </>
            )}
          </div>
        ) : sections.length === 0 ? (
          <div className="pt-8">
            <EmptyState icon={<ShieldAlert className="size-6" aria-hidden />} title={d.allergens.filterEmpty} text={d.allergens.filterEmptyHint} action={d.allergens.filterClear} onAction={clearFilter} />
          </div>
        ) : (
          <SectionList sections={sections} grid={grid} />
        )}
      </div>
    </section>
  );
}

function EmptyState({ icon, title, text, action, onAction }: { icon: React.ReactNode; title: string; text: string; action: string; onAction: () => void }) {
  return (
    <div className="grid place-items-center gap-3 rounded-sheet border border-dashed border-line bg-surface px-6 py-14 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-accent-soft text-accent-ink">{icon}</span>
      <p className="heading text-2xl">{title}</p>
      <p className="max-w-sm text-sm text-muted">{text}</p>
      <button type="button" onClick={onAction} className="mt-1 min-h-11 rounded-btn bg-accent px-6 text-sm font-bold text-accent-fg transition active:scale-95">
        {action}
      </button>
    </div>
  );
}

/**
 * Onglets de catégories : collés sous la barre flottante pendant qu'on parcourt la carte.
 * L'état « catégorie visible » vit ICI : quand on défile, seuls les onglets se redessinent, jamais la carte.
 */
function CategoryTabs({ sections }: { sections: Section[] }) {
  const d = useDesign();
  const [active, setActive] = useState<string>(sections[0]?.id ?? '');
  const barRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const els = sections.map((s) => document.getElementById(`cat-${s.id}`)).filter(Boolean) as HTMLElement[];
    if (els.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (hit[0]) setActive(hit[0].target.id.replace('cat-', ''));
      },
      { rootMargin: '-150px 0px -65% 0px', threshold: 0 },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [sections]);

  // recentre l'onglet actif DANS la barre (jamais scrollIntoView : il ferait défiler toute la page)
  useEffect(() => {
    const bar = barRef.current;
    const tab = bar?.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    if (!bar || !tab || bar.scrollWidth <= bar.clientWidth + 2) return;
    const b = bar.getBoundingClientRect();
    const tb = tab.getBoundingClientRect();
    const delta = tb.left - b.left - (b.width - tb.width) / 2;
    if (Math.abs(delta) > 4) bar.scrollBy({ left: delta, behavior: 'smooth' });
  }, [active]);

  return (
    <nav aria-label={d.menu.categories} className="sticky top-[4.6rem] z-30 mt-6 border-y border-line/70 bg-bg/90 py-2.5 backdrop-blur-xl md:top-[5.1rem]">
      <ul ref={barRef} className="no-scrollbar mx-auto flex max-w-6xl gap-2 overflow-x-auto px-5 md:px-6">
        {sections.map((s) => {
          const on = active === s.id;
          return (
            <li key={s.id} className="shrink-0">
              <button
                type="button"
                data-tab={s.id}
                aria-current={on ? 'true' : undefined}
                onClick={() => {
                  setActive(s.id);
                  document.getElementById(`cat-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className={cn(
                  'flex min-h-11 items-center whitespace-nowrap rounded-full border px-5 text-[14px] font-bold transition-colors',
                  on ? 'border-ink bg-ink text-bg' : 'border-ink/15 bg-surface text-ink hover:border-ink/40',
                )}
              >
                {s.title}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** La carte elle-même : elle ne se redessine jamais quand la catégorie visible change. */
const SectionList = memo(function SectionList({ sections, grid }: { sections: Section[]; grid: string }) {
  const d = useDesign();
  return (
    <div className="space-y-14 pt-10 md:space-y-20 md:pt-14">
      {sections.map((s) => (
        <section key={s.id} id={`cat-${s.id}`} aria-labelledby={`h-${s.id}`} className="scroll-mt-40 md:scroll-mt-44">
          <div className="mb-6 flex items-baseline justify-between gap-3 border-b border-line pb-4 md:mb-9">
            <h3 id={`h-${s.id}`} className="heading text-[clamp(1.7rem,3.4vw,2.5rem)] leading-none">
              {s.title}
            </h3>
            <span className="text-sm font-semibold text-muted">{s.products.length > 1 ? fmt(d.menu.products, { n: s.products.length }) : d.menu.product}</span>
          </div>
          <div className={grid}>
            {s.products.map((p) => (
              <MaisonProductCard key={`${s.id}-${p.id}`} product={p} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
});
