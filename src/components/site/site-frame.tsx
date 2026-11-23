import type { ReactNode } from 'react';
import type { Locale } from '@/i18n/config';
import { getDict } from '@/i18n/dictionaries';
import type { SiteData } from '@/lib/data/site';
import { themeToStyle } from '@/lib/theme';
import { CartDrawer } from './cart-drawer';
import { OrderModeSheet, OrderingBlockedSheet, OrderingNotice } from './order-mode';
import { SiteHeader } from './header';
import { ProductSheet } from './product-sheet';
import { SiteFooter } from './sections';
import { SiteProvider, type ClientTenant } from './site-context';
import { StickyCartBar } from './sticky-cart-bar';
import { SiteNotice } from './site-notice';

/**
 * Cadre commun à toutes les pages d'un snack : thème (variables CSS), en-tête, panier, fiche produit.
 * C'est ici que "un seul code, des sites tous différents" se joue : seules les variables changent.
 */
export function SiteFrame({ data, locale, children }: { data: SiteData; locale: Locale; children: ReactNode }) {
  const { tenant, catalog } = data;
  const dict = getDict(locale);

  const clientTenant: ClientTenant = {
    slug: tenant.slug,
    name: tenant.name,
    timezone: tenant.timezone,
    phone: tenant.phone,
    address: tenant.address,
    mapsUrl: tenant.mapsUrl,
    instagram: tenant.instagram,
    logoUrl: tenant.theme.logoUrl,
    minOrderCents: tenant.settings.minOrderCents,
    acceptTakeaway: tenant.settings.acceptTakeaway,
    acceptDineIn: tenant.settings.acceptDineIn,
    payCounterEnabled: tenant.settings.payCounterEnabled,
    payOnlineEnabled: tenant.settings.payOnlineEnabled,
    isDemo: tenant.isDemo,
    deliveryLinks: tenant.deliveryLinks,
    cartMessage: tenant.content.cartMessage,
  };

  return (
    <div data-site-root style={themeToStyle(tenant.theme)} className="flex min-h-dvh flex-col bg-bg font-body text-ink">
      <SiteProvider locale={locale} dict={dict} tenant={clientTenant} catalog={catalog}>
        <SiteHeader />
        <OrderingNotice />
        {tenant.content.notice && <SiteNotice text={tenant.content.notice.text} until={tenant.content.notice.until} timezone={tenant.timezone} locale={locale} />}
        <main className="flex-1">{children}</main>
        <SiteFooter tenant={tenant} dict={dict} />
        <div className="h-20 md:hidden" aria-hidden />
        <ProductSheet />
        <CartDrawer />
        <OrderModeSheet />
        <OrderingBlockedSheet />
        <StickyCartBar />
      </SiteProvider>
    </div>
  );
}

export function SiteSkeleton() {
  return (
    <div className="min-h-dvh animate-pulse bg-bg" aria-busy="true" aria-live="polite">
      <div className="h-16 border-b border-line" />
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-14 md:px-6">
        <div className="h-5 w-40 rounded-full bg-ink/10" />
        <div className="h-24 w-full max-w-2xl rounded-card bg-ink/10" />
        <div className="h-12 w-72 rounded-full bg-ink/10" />
      </div>
      <div className="mx-auto grid max-w-6xl gap-3 px-4 sm:grid-cols-2 md:px-6 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-36 rounded-card bg-ink/[0.07]" />
        ))}
      </div>
    </div>
  );
}
