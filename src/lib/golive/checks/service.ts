import { DAY_KEYS } from '@/lib/service';
import type { GoLiveCheck } from '../types';

export const horairesCheck: GoLiveCheck = {
  key: 'hours',
  label: 'Horaires d’ouverture',
  level: 'blocking',
  group: 'service',
  run: ({ tenant }) => {
    const raw = tenant.opening_hours && typeof tenant.opening_hours === 'object' ? (tenant.opening_hours as Record<string, unknown>) : {};
    const ok = DAY_KEYS.some((d) => Array.isArray(raw[d]) && (raw[d] as unknown[]).length > 0);
    return { ok, detail: ok ? 'Définis.' : 'Aucun horaire : le site afficherait « Fermé ».', href: ok ? undefined : `/admin/${tenant.slug}/settings` };
  },
};

export const modesCheck: GoLiveCheck = {
  key: 'modes',
  label: 'Modes et paiements',
  level: 'blocking',
  group: 'service',
  run: ({ tenant }) => {
    const ok = (tenant.accept_takeaway || tenant.accept_dine_in) && (tenant.pay_counter_enabled || tenant.pay_online_enabled);
    return { ok, detail: ok ? 'Au moins un mode de retrait et un moyen de paiement.' : 'Il faut au moins un mode de retrait (emporter ou sur place) et un moyen de paiement.', href: ok ? undefined : `/admin/${tenant.slug}/settings` };
  },
};

export const contactCheck: GoLiveCheck = {
  key: 'contact',
  label: 'Contact',
  level: 'warning',
  group: 'service',
  run: ({ tenant }) => {
    const ok = Boolean(tenant.phone && tenant.address);
    return { ok, detail: ok ? 'Téléphone et adresse renseignés.' : 'Téléphone ou adresse manquant : les clients ne sauront pas où venir.', href: ok ? undefined : `/admin/${tenant.slug}/settings` };
  },
};

export const logoCheck: GoLiveCheck = {
  key: 'brand',
  label: 'Logo',
  level: 'warning',
  group: 'image',
  run: ({ tenant }) => {
    const logo = (tenant.theme as { logoUrl?: unknown } | null)?.logoUrl;
    const ok = typeof logo === 'string' && logo.length > 0;
    return { ok, detail: ok ? 'Logo envoyé.' : 'Pas de logo (l’initiale du restaurant est affichée à la place).', href: ok ? undefined : `/admin/${tenant.slug}/site` };
  },
};
