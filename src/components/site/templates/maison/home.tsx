import { getDict } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/config';
import type { SiteData } from '@/lib/data/site';
import { Featured } from './featured';
import { MaisonHero } from './hero';
import { MaisonInfo } from './info';
import { MaisonMenu } from './menu';
import { SiteReveal } from './reveal';
import { Story } from './story';

/**
 * Accueil du gabarit « Maison » : un vrai site de marque.
 * héros plein écran → incontournables → la carte → « Bienvenue chez… » → infos pratiques.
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
      <Featured products={featured} />
      {/* Sans incontournables (moins de trois), la carte suit directement la grande image. */}
      <MaisonMenu followsHero={featured.length < 3} />
      <Story tenant={tenant} catalog={catalog} locale={locale} />
      <MaisonInfo tenant={tenant} locale={locale} dict={dict} />
    </>
  );
}
