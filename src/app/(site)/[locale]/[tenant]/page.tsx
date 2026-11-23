import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loc, isLocale } from '@/i18n/config';
import { getDict } from '@/i18n/dictionaries';
import { getSiteData } from '@/lib/data/site';
import { loadSite } from '@/lib/data/load-site';
import { Hero } from '@/components/site/hero';
import { MenuSection, PopularStrip } from '@/components/site/menu-section';
import { Engagements, InfoSection } from '@/components/site/sections';
import { SiteFrame, SiteSkeleton } from '@/components/site/site-frame';

export async function generateMetadata({ params }: PageProps<'/[locale]/[tenant]'>): Promise<Metadata> {
  const { locale, tenant: slug } = await params;
  const data = await getSiteData(slug);
  if (!data || !isLocale(locale)) return { title: 'Snack' };
  const { tenant } = data;
  const description = loc(tenant.content.hero.subtitle, locale);
  return {
    title: tenant.name,
    description,
    // les snacks de démonstration ne doivent jamais apparaître dans Google
    robots: tenant.isDemo ? { index: false, follow: false } : undefined,
    alternates: { languages: { fr: `/fr/${slug}`, en: `/en/${slug}` } },
    openGraph: { title: tenant.name, description, type: 'website', locale: locale === 'en' ? 'en_GB' : 'fr_FR' },
  };
}

export default function TenantPage(props: PageProps<'/[locale]/[tenant]'>) {
  return (
    <Suspense fallback={<SiteSkeleton />}>
      <TenantHome params={props.params} />
    </Suspense>
  );
}

async function TenantHome({ params }: Pick<PageProps<'/[locale]/[tenant]'>, 'params'>) {
  const { data, locale } = await loadSite(params);
  const dict = getDict(locale);
  const { tenant, catalog } = data;
  return (
    <SiteFrame data={data} locale={locale}>
      <Hero tenant={tenant} catalog={catalog} locale={locale} dict={dict} />
      <PopularStrip />
      <MenuSection variant={tenant.theme.menuVariant} />
      <Engagements tenant={tenant} locale={locale} />
      <InfoSection tenant={tenant} locale={locale} dict={dict} />
    </SiteFrame>
  );
}
