import 'server-only';
import { getUnavailability } from '@/lib/onboarding/public';
import { DEFAULT_THEME } from '@/lib/theme';
import { identityVersion } from '@/lib/site-identity';
import { getSiteData } from './site';

export type SiteIdentity = {
  name: string;
  accent: string;
  accentText: string;
  bg: string;
  logoUrl: string | null;
  heroImageUrl: string | null;
  isDemo: boolean;
  version: string;
};

/**
 * Nom et couleurs d'un snack pour le navigateur. Un snack en pause garde son nom ; un snack en préparation, suspendu
 * ou archivé ne révèle rien (null), comme sur sa page « indisponible ».
 */
export async function getSiteIdentity(slug: string): Promise<SiteIdentity | null> {
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return null;
  const data = await getSiteData(slug);
  if (data) {
    const { tenant } = data;
    const { colors, logoUrl, heroImageUrl } = tenant.theme;
    return {
      name: tenant.name,
      accent: colors.accent,
      accentText: colors.accentText,
      bg: colors.bg,
      logoUrl,
      heroImageUrl,
      isDemo: tenant.isDemo,
      version: identityVersion([tenant.name, colors.accent, logoUrl, heroImageUrl]),
    };
  }
  const name = (await getUnavailability(slug))?.name;
  if (!name) return null;
  const { accent, accentText, bg } = DEFAULT_THEME.colors;
  return { name, accent, accentText, bg, logoUrl: null, heroImageUrl: null, isDemo: false, version: identityVersion([name]) };
}
