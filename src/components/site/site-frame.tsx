import type { ReactNode } from 'react';
import type { Locale } from '@/i18n/config';
import { getDict } from '@/i18n/dictionaries';
import type { SiteData } from '@/lib/data/site';
import { themeToStyle } from '@/lib/theme';
import { CartDrawer } from './cart-drawer';
import { OrderModeSheet, OrderingBlockedSheet, OrderingNotice } from './order-mode';
import { ProductSheet } from './product-sheet';
import { SiteProvider, type ClientTenant } from './site-context';
import { SiteNotice } from './site-notice';
import { getServerKit } from './templates/server';

/**
 * Cadre commun à toutes les pages d'un snack : kit de marque + tokens du gabarit (variables CSS), en-tête, panier, fiche produit.
 * Le gabarit choisi (tenant.template) fournit l'en-tête, le pied de page et la barre de panier (templates/server.ts).
 */
export function SiteFrame({ data, locale, children }: { data: SiteData; locale: Locale; children: ReactNode }) {
  const { tenant, catalog } = data;
  const dict = getDict(locale);
  const kit = getServerKit(tenant.template);

  const clientTenant: ClientTenant = {
    slug: tenant.slug,
    name: tenant.name,
    template: tenant.template,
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
    preorderCounterAllowed: tenant.settings.preorderCounterAllowed,
    isDemo: tenant.isDemo,
    deliveryLinks: tenant.deliveryLinks,
    cartMessage: tenant.content.cartMessage,
    scheduleEnabled: tenant.settings.scheduleEnabled,
    tableMode: tenant.settings.tableMode,
  };

  return (
    <div data-site-root data-template={tenant.template} style={themeToStyle(tenant.theme, tenant.template)} className="flex min-h-dvh flex-col bg-bg font-body text-ink">
      {/* la barre du navigateur sur téléphone et le fond en bout de défilement prennent la couleur du restaurant */}
      <meta name="theme-color" content={tenant.theme.colors.bg} />
      <style>{`html{background-color:${tenant.theme.colors.bg}}`}</style>
      <SiteProvider locale={locale} dict={dict} tenant={clientTenant} catalog={catalog}>
        <a
          href="#main"
          className="fixed left-3 top-3 z-[60] -translate-y-24 rounded-btn bg-ink px-4 py-3 text-sm font-bold text-bg shadow-pop transition focus:translate-y-0"
        >
          {locale === 'en' ? 'Skip to content' : 'Aller au contenu'}
        </a>
        {tenant.content.notice && <SiteNotice text={tenant.content.notice.text} until={tenant.content.notice.until} timezone={tenant.timezone} locale={locale} />}
        <OrderingNotice />
        <kit.Header tenant={tenant} locale={locale} />
        <main id="main" className="flex-1">
          {children}
        </main>
        <kit.Footer tenant={tenant} dict={dict} locale={locale} />
        {/* place réservée à la barre de panier : de la couleur du pied de page, pour ne pas laisser de bande claire */}
        <div className="h-24 bg-[var(--c-deep)] lg:hidden" aria-hidden />
        <ProductSheet />
        <CartDrawer />
        <OrderModeSheet />
        <OrderingBlockedSheet />
        <kit.CartBar />
      </SiteProvider>
    </div>
  );
}

/** Chargement : la silhouette de l'accueil (barre flottante, grand titre, boutons) : aucun saut quand le contenu arrive. */
export function SiteSkeleton() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-[#15110f] px-5" aria-busy="true" role="status" aria-label="Chargement">
      <div className="absolute inset-x-3 top-3 mx-auto h-14 max-w-6xl animate-pulse rounded-full bg-white/10 md:inset-x-6 md:top-4" />
      <div className="animate-pulse space-y-6 text-center">
        <div className="mx-auto h-3 w-40 rounded-full bg-white/15" />
        <div className="mx-auto h-16 w-[min(80vw,34rem)] rounded-2xl bg-white/15 md:h-24" />
        <div className="mx-auto h-16 w-[min(60vw,24rem)] rounded-2xl bg-white/10 md:h-24" />
        <div className="mx-auto flex w-fit gap-3 pt-4">
          <div className="h-14 w-52 rounded-full bg-white/20" />
          <div className="hidden h-14 w-44 rounded-full bg-white/10 sm:block" />
        </div>
      </div>
    </div>
  );
}
