import { Suspense } from 'react';
import type { Metadata } from 'next';
import { TenantTheme } from '@/components/site/tenant-theme';
import { getSiteIdentity } from '@/lib/data/site-identity';
import { siteIconUrl, siteManifestUrl } from '@/lib/site-identity';

/** Tout ce que le navigateur affiche d'un snack (onglet, écran d'accueil, titres) porte SON nom et SON icône. */
export async function generateMetadata({ params }: LayoutProps<'/[locale]/[tenant]'>): Promise<Metadata> {
  const { locale, tenant: slug } = await params;
  const site = await getSiteIdentity(slug);
  if (!site) return {};
  const { name, version } = site;
  const png = (size: 32 | 180 | 192) => ({ url: siteIconUrl(slug, size, version), sizes: `${size}x${size}`, type: 'image/png' });
  return {
    title: { template: `%s · ${name}`, default: name },
    applicationName: name,
    appleWebApp: { title: name },
    manifest: siteManifestUrl(slug, locale, version),
    icons: { icon: [png(32), png(192)], apple: [png(180)] },
  };
}

export default function TenantLayout({ children, params }: LayoutProps<'/[locale]/[tenant]'>) {
  return (
    <>
      <Suspense fallback={null}>
        <TenantTheme params={params} />
      </Suspense>
      {children}
    </>
  );
}
