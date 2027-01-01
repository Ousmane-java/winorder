import 'server-only';
import type { Metadata } from 'next';
import { isLocale, type Locale } from '@/i18n/config';
import { getSiteData, type SiteData } from '@/lib/data/site';
import { loadSite } from '@/lib/data/load-site';
import { getPublicLegal } from './data';
import { retentionDays } from './platform';
import { LEGAL_LABELS, type LegalContext } from './texts';
import type { PublicLegal } from './types';

export type LegalPageData = { data: SiteData; locale: Locale; legal: PublicLegal; ctx: LegalContext };

/** Charge un snack (404 propre s'il n'existe pas ou n'est pas en ligne), sa fiche légale et le contexte des textes. */
export async function loadLegalPage(params: Promise<{ locale: string; tenant: string }>): Promise<LegalPageData> {
  const { data, locale } = await loadSite(params);
  const legal = await getPublicLegal(data.tenant.slug, data.tenant.id);
  const t = data.tenant;
  return {
    data,
    locale,
    legal,
    ctx: {
      locale,
      tenant: {
        name: t.name,
        address: t.address,
        phone: t.phone,
        acceptTakeaway: t.settings.acceptTakeaway,
        acceptDineIn: t.settings.acceptDineIn,
        payOnlineEnabled: t.settings.payOnlineEnabled,
        payCounterEnabled: t.settings.payCounterEnabled,
        hasDelivery: t.deliveryLinks.length > 0,
        counterExpiryMinutes: t.settings.counterExpiryMinutes,
      },
      legal,
      retentionDays: retentionDays(),
    },
  };
}

export type LegalPageKey = 'mentions-legales' | 'cgv' | 'confidentialite' | 'allergenes';
const TITLE: Record<LegalPageKey, 'notice' | 'terms' | 'privacy' | 'allergens'> = {
  'mentions-legales': 'notice',
  cgv: 'terms',
  confidentialite: 'privacy',
  allergenes: 'allergens',
};

/** Métadonnées d'une page légale : indexable (sauf snack de démonstration), versions FR/EN liées. */
export async function legalMetadata(page: LegalPageKey, params: Promise<{ locale: string; tenant: string }>): Promise<Metadata> {
  const { locale, tenant: slug } = await params;
  const data = await getSiteData(slug);
  if (!data || !isLocale(locale)) return { title: locale === 'en' ? 'Page not found' : 'Page introuvable', robots: { index: false, follow: false } };
  const label = LEGAL_LABELS[locale][TITLE[page]];
  return {
    title: label,
    robots: data.tenant.isDemo ? { index: false, follow: false } : undefined,
    alternates: { languages: { fr: `/fr/${slug}/${page}`, en: `/en/${slug}/${page}` } },
  };
}
