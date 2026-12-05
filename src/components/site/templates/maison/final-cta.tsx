import { Phone } from 'lucide-react';
import type { Locale } from '@/i18n/config';
import { getDesignDict } from '@/i18n/design';
import type { Catalog } from '@/lib/catalog/types';
import type { PublicTenant } from '@/lib/data/tenant';
import { HeroMedia } from './hero';
import { btn } from './button-styles';
import { OrderButton } from './order-buttons';
import { Em, Eyebrow } from './ui';

/** Appel final plein écran : même photo que l'accueil sous le voile de marque, une phrase, un bouton. */
export function FinalCta({ tenant, catalog, locale }: { tenant: PublicTenant; catalog: Catalog; locale: Locale }) {
  const t = getDesignDict(locale).maison;
  const tel = tenant.phone?.replace(/[^\d+]/g, '');
  return (
    <section aria-labelledby="final-title" className="relative isolate flex min-h-[78svh] items-center justify-center overflow-hidden bg-[var(--c-deep)] text-center text-white">
      <HeroMedia tenant={tenant} catalog={catalog} uid="final" video={false} />
      <div className="mz-rv relative z-10 mx-auto max-w-4xl px-5 py-24 md:px-6">
        <Eyebrow onDark>{tenant.name}</Eyebrow>
        <h2 id="final-title" className="heading mt-5 text-balance text-[clamp(2.6rem,7vw,5.6rem)] leading-[1] text-white">
          {t.final.title.pre}
          <Em onDark>{t.final.title.em}</Em>
        </h2>
        <p className="mx-auto mt-6 max-w-xl text-lg text-white/80">{t.final.text}</p>
        <div className="mt-10 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
          <OrderButton className="!min-h-14 !px-9 !text-base">{t.hero.order}</OrderButton>
          {tenant.phone && tel && (
            <a href={`tel:${tel}`} className={btn('ghostDark', '!min-h-14 !px-8 !text-base')}>
              <Phone className="size-4" aria-hidden />
              {t.info.callUs}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
