import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loc, isLocale } from '@/i18n/config';
import { getSiteData } from '@/lib/data/site';
import { loadSite } from '@/lib/data/load-site';
import { siteAlternates } from '@/lib/domains/public-url';
import { getSiteIdentity } from '@/lib/data/site-identity';
import { shareImageUrl } from '@/lib/site-identity';
import { SiteFrame, SiteSkeleton } from '@/components/site/site-frame';
import { getServerKit } from '@/components/site/templates/server';

export async function generateMetadata({ params }: PageProps<'/[locale]/[tenant]'>): Promise<Metadata> {
  const { locale, tenant: slug } = await params;
  const data = await getSiteData(slug);
  if (!data || !isLocale(locale)) return { title: locale === 'en' ? 'Page not found' : 'Page introuvable', robots: { index: false, follow: false } };
  const { tenant } = data;
  const description = loc(tenant.content.hero.subtitle, locale);
  const alternates = await siteAlternates(slug, locale);
  const identity = await getSiteIdentity(slug);
  // adresse complète exigée par WhatsApp et les réseaux, sur le même domaine que la page
  const image = identity ? { url: new URL(shareImageUrl(slug, identity.version), alternates.canonical).href, width: 1200, height: 630, alt: tenant.name } : null;
  return {
    title: tenant.name,
    description,
    // les snacks de démonstration ne doivent jamais apparaître dans Google
    robots: tenant.isDemo ? { index: false, follow: false } : undefined,
    // adresse canonique : le domaine du snack quand il en a un (aucun contenu dupliqué entre /fr/<snack> et son domaine)
    alternates: alternates,
    openGraph: { title: tenant.name, siteName: tenant.name, description, type: 'website', url: alternates.canonical, locale: locale === 'en' ? 'en_GB' : 'fr_FR', images: image ? [image] : undefined },
    twitter: image ? { card: 'summary_large_image', title: tenant.name, description, images: [image.url] } : undefined,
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
  const { Home } = getServerKit(data.tenant.template);
  return (
    <SiteFrame data={data} locale={locale}>
      <Home data={data} locale={locale} />
    </SiteFrame>
  );
}
