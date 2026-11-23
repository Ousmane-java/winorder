import type { Database } from '@/lib/supabase/database.types';
import type { Locale, Localized } from '@/i18n/config';
import { DAY_KEYS, parseClosures, type Closure, type OpeningHours } from '@/lib/service';
import { parseTheme, type Theme } from '@/lib/theme';
import { paymentsMode } from '@/lib/payments/config';
import { asLocalized } from './catalog';
import { parseContent, type SiteContent } from './content';
import { parseDeliveryLinks, type DeliveryLink } from './delivery';

export type TenantRow = Database['public']['Tables']['tenants']['Row'];

export type TenantSettings = {
  orderingEnabled: boolean;
  /** raison affichée aux clients quand les commandes sont en pause */
  pauseMessage: Localized | null;
  acceptTakeaway: boolean;
  acceptDineIn: boolean;
  payCounterEnabled: boolean;
  payOnlineEnabled: boolean;
  prepMinutes: number;
  extraMinutesPerOrder: number;
  rushExtraMinutes: number;
  counterExpiryMinutes: number;
  minOrderCents: number;
};

/** Ce que le public (et le navigateur) a le droit de voir d'un snack. */
export type PublicTenant = {
  id: string;
  slug: string;
  name: string;
  status: string;
  isDemo: boolean;
  defaultLocale: Locale;
  timezone: string;
  theme: Theme;
  content: SiteContent;
  phone: string | null;
  address: string | null;
  instagram: string | null;
  mapsUrl: string | null;
  openingHours: OpeningHours;
  closures: Closure[];
  deliveryLinks: DeliveryLink[];
  settings: TenantSettings;
};

const TIME = /^\d{2}:\d{2}$/;

export function parseHours(raw: unknown): OpeningHours {
  const out: OpeningHours = {};
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const day of DAY_KEYS) {
    const ranges = r[day];
    if (!Array.isArray(ranges)) continue;
    out[day] = ranges
      .filter(
        (x): x is [string, string] =>
          Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string' && TIME.test(x[0]) && TIME.test(x[1]),
      )
      .map(([a, b]) => [a, b] as [string, string]);
  }
  return out;
}

export function toPublicTenant(row: TenantRow): PublicTenant {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    status: row.status,
    isDemo: row.is_demo,
    defaultLocale: row.default_locale === 'en' ? 'en' : 'fr',
    timezone: row.timezone,
    theme: parseTheme(row.theme),
    content: parseContent(row.content, row.name),
    phone: row.phone,
    address: row.address,
    instagram: row.instagram,
    mapsUrl: row.maps_url,
    openingHours: parseHours(row.opening_hours),
    closures: parseClosures(row.closures),
    deliveryLinks: parseDeliveryLinks(row.delivery_links),
    settings: {
      orderingEnabled: row.ordering_enabled,
      pauseMessage: row.pause_message && typeof row.pause_message === 'object' && !Array.isArray(row.pause_message) && (row.pause_message as { fr?: unknown }).fr ? asLocalized(row.pause_message) : null,
      acceptTakeaway: row.accept_takeaway,
      acceptDineIn: row.accept_dine_in,
      payCounterEnabled: row.pay_counter_enabled,
      // actif seulement si le snack l'a activé ET que ce serveur sait encaisser (Stripe ou démo)
      payOnlineEnabled: row.pay_online_enabled && (paymentsMode() === 'stripe' || (paymentsMode() === 'demo' && row.is_demo)),
      prepMinutes: row.prep_minutes,
      extraMinutesPerOrder: row.extra_minutes_per_order,
      rushExtraMinutes: row.rush_extra_minutes,
      counterExpiryMinutes: row.counter_expiry_minutes,
      minOrderCents: row.min_order_cents,
    },
  };
}
