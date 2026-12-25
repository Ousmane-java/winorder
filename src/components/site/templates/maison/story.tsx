import type { CSSProperties } from 'react';
import { Sparkles } from 'lucide-react';
import { loc, type Locale } from '@/i18n/config';
import { getDesignDict } from '@/i18n/design';
import type { Catalog } from '@/lib/catalog/types';
import type { PublicTenant } from '@/lib/data/tenant';
import { ENGAGEMENT_GLYPHS } from '../../engagement-icon';
import { ItemImage } from '../../item-image';
import { Eyebrow, Em } from './ui';

/** Photo de l'histoire : un produit mis en avant, sinon la couverture, sinon une illustration de la carte (jamais un cadre vide). */
function storyImage(tenant: PublicTenant, catalog: Catalog) {
  const featured = catalog.products.find((p) => p.imageUrl && p.isFeatured) ?? catalog.products.find((p) => p.imageUrl);
  if (featured) return { src: featured.imageUrl, visual: featured.visual };
  const cat = catalog.categories[0];
  return { src: tenant.theme.heroImageUrl, visual: cat?.visual ?? catalog.products[0]?.visual ?? { kind: 'plate' as const, tone: '#999999' } };
}

/** « Bienvenue chez… » : photo à gauche, texte d'accueil et engagements en icônes à droite. Masquée si le snack n'a rien écrit. */
export function Story({ tenant, catalog, locale }: { tenant: PublicTenant; catalog: Catalog; locale: Locale }) {
  const t = getDesignDict(locale).maison;
  const { hero, engagements, engagementsTitle } = tenant.content;
  const lead = loc(hero.subtitle, locale);
  if (!lead && engagements.length === 0) return null;
  const img = storyImage(tenant, catalog);

  return (
    <section id="histoire" aria-labelledby="story-title" className="scroll-mt-24 overflow-hidden py-24 md:py-36">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 md:px-6 lg:grid-cols-[1fr_1.05fr] lg:gap-24">
        <div className="mz-rv relative mx-auto w-full max-w-md lg:max-w-none">
          <div className="absolute -inset-4 -z-10 rounded-[calc(var(--r-sheet)+1rem)] bg-accent-soft" aria-hidden />
          <ItemImage src={img.src} visual={img.visual} art="bleed" className="aspect-[4/5] w-full rounded-[var(--r-sheet)] shadow-pop" />
          <div className="absolute -bottom-6 left-4 flex items-center gap-3 rounded-[var(--radius)] bg-surface px-5 py-4 shadow-pop md:-left-6">
            <span className="grid size-10 place-items-center rounded-full bg-accent-soft text-accent-ink">
              <Sparkles className="size-5" aria-hidden />
            </span>
            <div>
              <p className="heading text-lg leading-tight">{t.story.tag}</p>
              {tenant.address && <p className="max-w-[14rem] truncate text-[13px] text-muted">{tenant.address}</p>}
            </div>
          </div>
        </div>

        <div className="mz-rv" style={{ '--d': '120ms' } as CSSProperties}>
          <Eyebrow>{t.story.eyebrow}</Eyebrow>
          <h2 id="story-title" className="heading mt-3 text-[clamp(2.1rem,5vw,3.6rem)] leading-[1.05]">
            {/^chez\s/i.test(tenant.name) ? t.story.welcome.pre.replace(/chez $/i, '') : t.story.welcome.pre}
            <Em>{tenant.name}</Em>
          </h2>
          {lead && <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">{lead}</p>}
          {engagements.length > 0 && (
            <>
              {loc(engagementsTitle, locale) && <h3 className="heading mt-10 text-xl text-ink/90">{loc(engagementsTitle, locale)}</h3>}
              <ul className={`mt-5 grid gap-x-8 gap-y-6 ${engagements.length > 3 ? 'sm:grid-cols-2' : ''}`}>
                {engagements.map((e, i) => {
                  const Icon = ENGAGEMENT_GLYPHS[e.icon];
                  return (
                    <li key={i} className="flex gap-4">
                      <span className="grid size-12 shrink-0 place-items-center rounded-[16px] bg-accent-soft text-accent-ink">
                        <Icon className="size-5" aria-hidden />
                      </span>
                      <div>
                        <h4 className="font-bold leading-snug">{loc(e.title, locale)}</h4>
                        <p className="mt-0.5 text-[15px] leading-relaxed text-muted">{loc(e.text, locale)}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
