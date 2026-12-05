import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { getUnavailability } from '@/lib/onboarding/public';
import { isLocale, type Locale } from '@/i18n/config';
import { getSiteData, type SiteData } from './site';

/** Lit les paramètres d'adresse (langue + snack) et charge les données ; 404 si l'un est invalide. */
export async function loadSite(
  params: Promise<{ locale: string; tenant: string }>,
): Promise<{ data: SiteData; locale: Locale }> {
  const { locale, tenant } = await params;
  if (!isLocale(locale)) notFound();
  const data = await getSiteData(tenant);
  if (!data) {
    // snack en préparation, en pause, suspendu ou archivé : une page claire plutôt qu'un 404 (adresse inexistante = 404)
    if (await getUnavailability(tenant)) redirect(`/${locale}/${tenant}/indisponible`);
    notFound();
  }
  return { data, locale };
}
