import type { Locale } from '@/i18n/config';
import type { PublicTenant } from '@/lib/data/tenant';
import { MaisonNav } from './nav';

/** Barre de navigation flottante (pilule) : les liens d'ancre ne proposent que les sections qui existent vraiment. */
export function MaisonHeader({ tenant }: { tenant: PublicTenant; locale: Locale }) {
  const hasStory = Boolean(tenant.content.hero.subtitle.fr) || tenant.content.engagements.length > 0;
  return <MaisonNav hasStory={hasStory} />;
}
