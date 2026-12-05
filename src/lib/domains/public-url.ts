import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { createSupabaseAnonClient } from '@/lib/supabase/server';
import { getDomainConfig } from './config';

/**
 * Adresses publiques d'un snack, à utiliser PARTOUT où l'on fabrique un lien vers son site (e-mails, QR code, partage, balises).
 *
 *   · adresse CANONIQUE (pour les moteurs de recherche) : son domaine principal vérifié, sinon l'adresse de la plateforme /fr/<snack> ;
 *     l'adresse automatique <snack>.<racine> n'est jamais canonique (c'est un alias) ;
 *   · adresse de PARTAGE : son domaine principal, sinon l'adresse automatique, sinon l'adresse de la plateforme.
 * La lecture est mise en cache sous l'étiquette `tenant:<slug>` : un changement de domaine la rafraîchit tout de suite.
 */
async function primaryDomainOf(slug: string): Promise<string | null> {
  'use cache';
  cacheTag(`tenant:${slug}`);
  cacheLife('minutes');
  const { data } = await createSupabaseAnonClient().rpc('primary_domain', { p_slug: slug });
  return typeof data === 'string' && data ? data : null;
}

const localeOf = (l: string) => (l === 'en' ? 'en' : 'fr');

function platformBase(): string {
  return (getDomainConfig().siteOrigin ?? 'http://localhost:3210').replace(/\/$/, '');
}

/** Adresse canonique d'une page du snack (path commence par « / » ou est vide). */
export async function canonicalUrl(slug: string, locale: string, path = ''): Promise<string> {
  const domain = await primaryDomainOf(slug);
  const l = localeOf(locale);
  return domain ? `https://${domain}/${l}${path}` : `${platformBase()}/${l}/${slug}${path}`;
}

/** Balises canonique + langues alternatives de la page d'accueil d'un snack. */
export async function siteAlternates(slug: string, locale: string): Promise<{ canonical: string; languages: { fr: string; en: string } }> {
  const [fr, en] = await Promise.all([canonicalUrl(slug, 'fr'), canonicalUrl(slug, 'en')]);
  return { canonical: localeOf(locale) === 'en' ? en : fr, languages: { fr, en } };
}

/** Adresse à donner aux clients (QR code, lien à partager, e-mails). */
export async function shareUrl(slug: string, locale: string, path = ''): Promise<string> {
  const domain = await primaryDomainOf(slug);
  const l = localeOf(locale);
  if (domain) return `https://${domain}/${l}${path}`;
  const { rootDomain } = getDomainConfig();
  if (rootDomain) return `https://${slug}.${rootDomain}/${l}${path}`;
  return `${platformBase()}/${l}/${slug}${path}`;
}
