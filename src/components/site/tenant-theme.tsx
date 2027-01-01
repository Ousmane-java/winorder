import { getSiteData } from '@/lib/data/site';
import { themeToStyle } from '@/lib/theme';

/** Pages sans en-tête (introuvable, panne) : mêmes couleurs et polices que le site du restaurant, jamais un habillage par défaut. */
export async function TenantTheme({ params }: { params: Promise<{ tenant: string }> }) {
  const { tenant: slug } = await params;
  const data = await getSiteData(slug);
  if (!data) return null;
  const css = Object.entries(themeToStyle(data.tenant.theme, data.tenant.template))
    .map(([key, value]) => `${key}:${value}`)
    .join(';');
  return <style>{`[data-tenant-page]{${css}}`}</style>;
}
