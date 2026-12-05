import { Suspense, type CSSProperties } from 'react';
import { loc, type Locale } from '@/i18n/config';
import { getDesignDict } from '@/i18n/design';
import { getDict } from '@/i18n/dictionaries';
import type { Catalog } from '@/lib/catalog/types';
import type { PublicTenant } from '@/lib/data/tenant';
import { ItemImage } from '../../item-image';
import { FoodArt } from '@/components/visuals/food-art';
import { ServiceBadge, ServiceBadgeFallback } from '../../service-badge';
import { CoverVideo } from './cover-video';
import { btn } from './button-styles';
import { OrderButton } from './order-buttons';
import { templateVariants } from '@/lib/design/templates';
import { Em, splitTitle } from './ui';

/** Taille du titre selon sa longueur : un slogan long ne déborde jamais, un nom court est énorme. */
function titleSize(len: number): string {
  if (len <= 22) return 'clamp(3.4rem, 11.5vw, 9rem)';
  if (len <= 40) return 'clamp(3rem, 8.6vw, 7rem)';
  return 'clamp(2.5rem, 6.6vw, 5.4rem)';
}

/**
 * Fond du héros : la photo (ou la vidéo) du snack sous un voile de la couleur de la marque.
 * Sans photo : dégradé de la marque, motif de points et illustrations des plats : jamais un grand vide.
 */
export function HeroMedia({ tenant, catalog, uid = 'hero', video = true }: { tenant: PublicTenant; catalog: Catalog; uid?: string; /** false : l'image seule (l'appel final ne relance pas la vidéo) */ video?: boolean }) {
  const { heroImageUrl, heroVideoUrl } = tenant.theme;
  const arts = catalog.categories.filter((c) => c.visual.kind !== 'plate').slice(0, 3);
  return (
    <>
      {heroImageUrl || heroVideoUrl ? (
        <div className="mz-zoom absolute inset-0">
          {heroImageUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- photo de couverture envoyée par le snack
            <img src={heroImageUrl} alt="" width={1600} height={1000} fetchPriority="high" decoding="async" className="absolute inset-0 size-full object-cover" />
          )}
          {video && heroVideoUrl && <CoverVideo src={heroVideoUrl} poster={heroImageUrl} />}
        </div>
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(70% 80% at 85% 8%, color-mix(in srgb, var(--c-accent) 85%, transparent), transparent 62%), radial-gradient(60% 70% at 0% 100%, color-mix(in srgb, var(--c-accent) 50%, transparent), transparent 70%), var(--c-deep)',
          }}
        >
          <svg className="absolute inset-0 size-full opacity-[0.1]" aria-hidden>
            <defs>
              <pattern id={`${uid}-dots`} width="26" height="26" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1.5" fill="white" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#${uid}-dots)`} />
          </svg>
          <div className="pointer-events-none absolute inset-0 hidden opacity-25 md:block" aria-hidden>
            {arts.map((c, i) => (
              <div
                key={c.id}
                className="absolute drop-shadow-2xl"
                style={{
                  width: i === 0 ? '24vw' : '15vw',
                  maxWidth: i === 0 ? 340 : 210,
                  aspectRatio: '1',
                  left: i === 0 ? '4%' : undefined,
                  right: i === 0 ? undefined : i === 1 ? '5%' : '17%',
                  top: i === 0 ? '52%' : i === 1 ? '20%' : '62%',
                  transform: `rotate(${(i - 1) * 12}deg)`,
                }}
              >
                <FoodArt visual={c.visual} />
              </div>
            ))}
          </div>
        </div>
      )}
      {/* voile de couleur : photo toujours lisible, titre blanc toujours lisible */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, color-mix(in srgb, var(--c-deep) 78%, transparent) 0%, color-mix(in srgb, var(--c-deep) 52%, transparent) 38%, color-mix(in srgb, var(--c-deep) 62%, transparent) 70%, color-mix(in srgb, var(--c-deep) 92%, transparent) 100%)',
        }}
        aria-hidden
      />
    </>
  );
}

function Scroller({ label, dark }: { label: string; dark: boolean }) {
  return (
    <a
      href="#suite"
      className={`absolute inset-x-0 bottom-6 z-10 mx-auto flex w-fit flex-col items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.24em] transition ${dark ? 'text-white/75 hover:text-white' : 'text-ink/60 hover:text-ink'}`}
    >
      <span className={`relative h-9 w-px overflow-hidden ${dark ? 'bg-white/25' : 'bg-ink/20'}`} aria-hidden>
        <span className={`mz-line absolute inset-0 ${dark ? 'bg-white' : 'bg-ink'}`} />
      </span>
      {label}
    </a>
  );
}

const d = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;

/**
 * Accueil du site. Trois dispositions (variante `hero` du gabarit) :
 *  - « immersive » (Maison) : photo plein écran sous voile de couleur, titre centré énorme ;
 *  - « poster » (Street) : photo plein écran, titre géant aligné à gauche, en bas de l'écran ;
 *  - « split » (Bistro) : texte sur fond crème à gauche, photo dans un cadre en arche à droite.
 * Toutes : titre éditorial avec un mot de couleur, deux boutons, état du snack, « Découvrir ».
 */
export function MaisonHero({ tenant, catalog, locale }: { tenant: PublicTenant; catalog: Catalog; locale: Locale }) {
  const dict = getDict(locale);
  const t = getDesignDict(locale).maison;
  const variant = templateVariants(tenant.template).hero;
  const { hero } = tenant.content;
  const eyebrow = loc(hero.eyebrow, locale);
  const title = loc(hero.title, locale) || tenant.name;
  const { pre, em, post } = splitTitle(title);

  const badge = (tone: 'onDark' | 'surface') => (
    <Suspense fallback={<ServiceBadgeFallback tone={tone} />}>
      <ServiceBadge tenant={tenant} locale={locale} dict={dict} tone={tone} />
    </Suspense>
  );

  if (variant === 'split') {
    const cover = tenant.theme.heroImageUrl ?? catalog.products.find((p) => p.imageUrl)?.imageUrl ?? null;
    const visual = catalog.categories[0]?.visual ?? catalog.products[0]?.visual ?? { kind: 'plate' as const, tone: '#999999' };
    return (
      <section data-home-hero aria-labelledby="hero-title" className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-bg">
        <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-5 pb-28 pt-[calc(var(--nav-h)+0.5rem)] md:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:pb-24">
          <div className="order-2 lg:order-1">
            {eyebrow && (
              <p className="mz-in mb-5 text-[0.72rem] font-bold uppercase tracking-[0.24em] text-accent-ink" style={d(100)}>
                {eyebrow}
              </p>
            )}
            <h1 id="hero-title" className="heading mz-in text-balance leading-[0.98]" style={{ fontSize: 'clamp(2.8rem, 7vw, 5.6rem)', ...d(200) }}>
              {pre}
              <Em>{em}</Em>
              {post}
            </h1>
            <div className="mz-in mt-9 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center" style={d(380)}>
              <OrderButton className="!min-h-14 !px-8 !text-base">{t.hero.order}</OrderButton>
              <a href="#menu" className={btn('outline', '!min-h-14 !px-8 !text-base')}>
                {t.hero.menu}
              </a>
            </div>
            <div className="mz-in mt-7" style={d(520)}>
              {badge('surface')}
            </div>
          </div>
          <div className="mz-in relative order-1 mx-auto w-full max-w-md lg:order-2 lg:max-w-none" style={d(150)}>
            <ItemImage src={cover} visual={visual} art="bleed" className="aspect-[4/3] w-full rounded-t-[999px] rounded-b-[var(--r-sheet)] shadow-pop sm:aspect-[4/3.4] lg:aspect-[4/5]" />
          </div>
        </div>
        <Scroller label={t.hero.discover} dark={false} />
        <span id="suite" className="absolute bottom-0" aria-hidden />
      </section>
    );
  }

  const poster = variant === 'poster';
  return (
    <section data-home-hero aria-labelledby="hero-title" className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-[var(--c-deep)] text-white">
      <HeroMedia tenant={tenant} catalog={catalog} />
      <div
        className={
          poster
            ? 'relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-start justify-end px-5 pb-28 pt-[calc(var(--nav-h)+1.5rem)] text-left md:px-6'
            : 'relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-5 pb-28 pt-[calc(var(--nav-h)+1.5rem)] text-center md:px-6'
        }
      >
        {eyebrow && (
          <p className="mz-in mb-6 inline-flex items-center gap-3 text-[0.72rem] font-bold uppercase tracking-[0.24em] text-white/85" style={d(100)}>
            {!poster && <span className="h-px w-8 bg-white/50" aria-hidden />}
            {eyebrow}
            <span className="h-px w-8 bg-white/50" aria-hidden />
          </p>
        )}
        <h1
          id="hero-title"
          className={`heading mz-in text-balance ${poster ? 'max-w-5xl leading-[0.88]' : 'max-w-5xl leading-[0.94]'}`}
          style={{ fontSize: poster ? 'clamp(3.6rem, 14vw, 10.5rem)' : titleSize(title.length), ...d(220) }}
        >
          {pre}
          <Em onDark>{em}</Em>
          {post}
        </h1>
        <div className={`mz-in mt-10 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center ${poster ? 'w-full sm:w-auto' : ''}`} style={d(420)}>
          <OrderButton className="!min-h-14 !px-8 !text-base">{t.hero.order}</OrderButton>
          <a href="#menu" className={btn('ghostDark', '!min-h-14 !px-8 !text-base')}>
            {t.hero.menu}
          </a>
        </div>
        <div className="mz-in mt-8" style={d(560)}>
          {badge('onDark')}
        </div>
      </div>
      <Scroller label={t.hero.discover} dark />
      <span id="suite" className="absolute bottom-0" aria-hidden />
    </section>
  );
}
