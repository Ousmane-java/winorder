import type { Localized } from '@/i18n/config';
import { asLocalized } from './catalog';

/** Pictogrammes autorisés pour les "engagements" (liste fermée). */
export const ENGAGEMENT_ICONS = [
  'flame',
  'leaf',
  'clock',
  'heart',
  'shield-check',
  'sparkles',
  'utensils',
  'map-pin',
  'badge-check',
  'wheat',
] as const;
export type EngagementIcon = (typeof ENGAGEMENT_ICONS)[number];

export type SiteContent = {
  hero: { eyebrow: Localized; title: Localized; subtitle: Localized };
  engagements: { icon: EngagementIcon; title: Localized; text: Localized }[];
  engagementsTitle: Localized;
  /** bandeau d'information tout en haut du site (promo, délai exceptionnel…) ; `until` = dernier jour affiché (YYYY-MM-DD) */
  notice: { text: Localized; until: string | null } | null;
  /** petit message dans le panier et au paiement (ex. « sauce maison offerte dès 15 € ») */
  cartMessage: Localized | null;
};

const EMPTY: Localized = { fr: '' };

function clip(value: Localized, max: number): Localized {
  return { fr: value.fr.slice(0, max), en: value.en?.slice(0, max) };
}

export function parseContent(raw: unknown, tenantName: string): SiteContent {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const hero = (r.hero && typeof r.hero === 'object' ? r.hero : {}) as Record<string, unknown>;
  const list = Array.isArray(r.engagements) ? r.engagements : [];

  const n = (r.notice && typeof r.notice === 'object' ? r.notice : {}) as Record<string, unknown>;
  const noticeText = clip(asLocalized(n.text ?? EMPTY), 140);
  const cartMessage = clip(asLocalized(r.cartMessage ?? EMPTY), 140);
  const until = typeof n.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n.until) ? n.until : null;

  return {
    notice: noticeText.fr ? { text: noticeText, until } : null,
    cartMessage: cartMessage.fr ? cartMessage : null,
    hero: {
      eyebrow: clip(asLocalized(hero.eyebrow), 60),
      title: clip(asLocalized(hero.title, tenantName), 120),
      subtitle: clip(asLocalized(hero.subtitle), 240),
    },
    engagementsTitle: clip(asLocalized(r.engagementsTitle, 'Nos engagements'), 80),
    engagements: list.slice(0, 6).map((item) => {
      const e = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const icon = (ENGAGEMENT_ICONS as readonly string[]).includes(e.icon as string)
        ? (e.icon as EngagementIcon)
        : 'sparkles';
      return { icon, title: clip(asLocalized(e.title ?? EMPTY), 60), text: clip(asLocalized(e.text ?? EMPTY), 200) };
    }),
  };
}
