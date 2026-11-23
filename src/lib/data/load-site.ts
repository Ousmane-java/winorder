import 'server-only';
import { notFound } from 'next/navigation';
import { isLocale, type Locale } from '@/i18n/config';
import { getSiteData, type SiteData } from './site';

/** Lit les paramètres d'adresse (langue + snack) et charge les données ; 404 si l'un est invalide. */
export async function loadSite(
  params: Promise<{ locale: string; tenant: string }>,
): Promise<{ data: SiteData; locale: Locale }> {
  const { locale, tenant } = await params;
  if (!isLocale(locale)) notFound();
  const data = await getSiteData(tenant);
  if (!data) notFound();
  return { data, locale };
}
