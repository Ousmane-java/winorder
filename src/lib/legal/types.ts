import type { Localized } from '@/i18n/config';
import type { Database } from '@/lib/supabase/database.types';

export type LegalRow = Database['public']['Tables']['tenant_legal']['Row'];

/** Fiche légale d'un snack, telle qu'elle est publiée (tout est destiné à être public : mentions légales). */
export type PublicLegal = {
  companyName: string;
  legalForm: string;
  siret: string;
  vatNumber: string;
  headOfficeAddress: string;
  phone: string;
  contactEmail: string;
  publicationDirector: string;
  mediatorName: string;
  mediatorAddress: string;
  mediatorWebsite: string;
  hostName: string;
  hostDetails: string;
  privacyEmail: string;
  /** CGV propres au snack ; `fr` vide = on utilise le modèle fourni */
  cgvCustom: Localized;
  reviewConfirmedAt: string | null;
  allergensConfirmedAt: string | null;
};

export const EMPTY_LEGAL: PublicLegal = {
  companyName: '',
  legalForm: '',
  siret: '',
  vatNumber: '',
  headOfficeAddress: '',
  phone: '',
  contactEmail: '',
  publicationDirector: '',
  mediatorName: '',
  mediatorAddress: '',
  mediatorWebsite: '',
  hostName: 'Winorder',
  hostDetails: '',
  privacyEmail: '',
  cgvCustom: { fr: '' },
  reviewConfirmedAt: null,
  allergensConfirmedAt: null,
};

function localized(value: unknown): Localized {
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    const fr = typeof v.fr === 'string' ? v.fr : '';
    const en = typeof v.en === 'string' && v.en.trim() ? v.en : undefined;
    return en ? { fr, en } : { fr };
  }
  return { fr: '' };
}

export function parseLegalRow(row: LegalRow | null | undefined): PublicLegal {
  if (!row) return EMPTY_LEGAL;
  return {
    companyName: row.company_name,
    legalForm: row.legal_form,
    siret: row.siret,
    vatNumber: row.vat_number,
    headOfficeAddress: row.head_office_address,
    phone: row.phone,
    contactEmail: row.contact_email,
    publicationDirector: row.publication_director,
    mediatorName: row.mediator_name,
    mediatorAddress: row.mediator_address,
    mediatorWebsite: row.mediator_website,
    hostName: row.host_name || 'Winorder',
    hostDetails: row.host_details,
    privacyEmail: row.privacy_email,
    cgvCustom: localized(row.cgv_custom),
    reviewConfirmedAt: row.review_confirmed_at,
    allergensConfirmedAt: row.allergens_confirmed_at,
  };
}

/** « 12345678900012 » → « 123 456 789 00012 » (affichage). */
export function formatSiret(siret: string): string {
  const d = siret.replace(/\D/g, '');
  return d.length === 14 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}` : siret;
}
