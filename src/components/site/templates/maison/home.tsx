import { getDict } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/config';
import type { SiteData } from '@/lib/data/site';
import { Featured } from './featured';
import { FinalCta } from './final-cta';
import { MaisonHero } from './hero';
import { HowToOrder } from './how';
import { MaisonInfo } from './info';
import { Marquee } from './marquee';
import { MaisonMenu } from './menu';
import { SiteReveal } from './reveal';
import { Story } from './story';

/**
 * Accueil du gabarit « Maison » : un vrai site de marque.
 * héros plein écran → bandeau des catégories → « Bienvenue chez… » → incontournables → la carte → comment commander → infos → appel final.
 * Chaque section se masque d'elle-même quand le snack n'a pas le contenu correspondant.
 */
export function MaisonHome({ data, locale }: { data: SiteData; locale: Locale }) {
  const dict = getDict(locale);
  const { tenant, catalog } = data;
  const featured = catalog.products.filter((p) => p.isFeatured && p.isAvailable && p.orderable).slice(0, 8);
  return (
    <>
      <SiteReveal />
      <MaisonHero tenant={tenant} catalog={catalog} locale={locale} />
      <Marquee catalog={catalog} locale={locale} template={tenant.template} />
      <Story tenant={tenant} catalog={catalog} locale={locale} />
      <Featured products={featured} />
      <MaisonMenu />
      <HowToOrder tenant={tenant} locale={locale} />
      <MaisonInfo tenant={tenant} locale={locale} dict={dict} />
      <FinalCta tenant={tenant} catalog={catalog} locale={locale} />
    </>
  );
}
