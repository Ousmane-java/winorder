import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

export type Db = SupabaseClient<Database>;

/** « blocking » : empêche la mise en ligne (sauf forçage avec raison). « warning » : à corriger, mais ne bloque pas. */
export type GoLiveLevel = 'blocking' | 'warning';

export type GoLiveGroup = 'carte' | 'service' | 'comptes' | 'paiement' | 'image' | 'legal' | 'technique';

export const GROUP_LABEL: Record<GoLiveGroup, string> = {
  carte: 'Carte',
  service: 'Service',
  comptes: 'Comptes',
  paiement: 'Paiement',
  image: 'Image',
  legal: 'Légal',
  technique: 'Technique',
};

type TenantRow = Database['public']['Tables']['tenants']['Row'];

/** Tout ce dont les contrôles ont besoin, lu UNE fois (un contrôle ne fait donc pas ses propres requêtes dans le cas courant). */
export type GoLiveContext = {
  db: Db;
  tenant: TenantRow;
  products: { id: string; category_id: string; price_cents: number; image_url: string | null; is_available: boolean; allergens: string[]; allergens_declared: boolean }[];
  options: { image_url: string | null }[];
  activeCategories: number;
  /** comptes gérants rattachés, avec leur dernière connexion (null = jamais connecté) */
  managers: { userId: string; email: string | null; lastSignInAt: string | null }[];
  payments: { stripeAccountId: string | null; chargesEnabled: boolean } | null;
  /** adresse du paiement : « demo », « stripe » ou « off » (configuration du serveur) */
  paymentsMode: 'demo' | 'stripe' | 'off';
};

/** `short` : la même chose en quelques mots, pour la liste « À faire » de l’accueil. */
export type GoLiveOutcome = { ok: boolean; detail: string; href?: string; short?: string };

/** Un contrôle : petite fonction pure sur le contexte. D'autres chantiers en ajoutent (fiche légale, origine des viandes, domaine…). */
export type GoLiveCheck = {
  key: string;
  label: string;
  level: GoLiveLevel;
  group: GoLiveGroup;
  run: (ctx: GoLiveContext) => GoLiveOutcome | Promise<GoLiveOutcome>;
};

export type GoLiveResult = {
  key: string;
  label: string;
  level: GoLiveLevel;
  group: GoLiveGroup;
  ok: boolean;
  detail: string;
  short?: string;
  href: string | null;
};

export type GoLiveSummary = { blockers: GoLiveResult[]; warnings: GoLiveResult[]; passed: number; total: number; ready: boolean };
