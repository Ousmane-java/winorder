import { loc, type Locale } from '@/i18n/config';
import type { Catalog } from '@/lib/catalog/types';
import { templateVariants } from '@/lib/design/templates';

/** Bandeau défilant des catégories de la carte (décoratif : la carte elle-même est accessible plus bas). */
export function Marquee({ catalog, locale, template }: { catalog: Catalog; locale: Locale; template: string }) {
  const hero = templateVariants(template).hero;
  const names = catalog.categories.filter((c) => catalog.products.some((p) => p.categoryId === c.id)).map((c) => loc(c.name, locale));
  if (names.length === 0) return null;
  const reps = Math.max(2, Math.ceil(12 / names.length));
  const run = Array.from({ length: reps }).flatMap(() => names);
  return (
    <div className={`mz-marquee-wrap relative overflow-hidden py-5 md:py-7 ${hero === 'poster' ? 'border-y-2 border-ink bg-ink text-bg' : hero === 'split' ? 'border-y border-ink/15 bg-accent-soft text-ink' : 'bg-accent text-accent-fg'}`} aria-hidden>
      <div className="mz-marquee flex w-max items-center">
        {[0, 1].map((copy) => (
          <div key={copy} className="flex shrink-0 items-center">
            {run.map((name, i) => (
              <span key={`${copy}-${i}`} className="flex shrink-0 items-center">
                <span className={`heading px-6 text-[clamp(1.5rem,3.4vw,2.6rem)] leading-none md:px-10 ${hero === 'poster' ? '' : 'italic'}`}>{name}</span>
                <span className={`text-lg ${hero === 'poster' ? 'text-accent' : 'opacity-60'}`}>{hero === 'poster' ? '★' : '✦'}</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
