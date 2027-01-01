import { z } from 'zod';

/** Données d'un contrat entre Winorder (prestataire) et un snack (client). Montants en centimes. */

const text = (max = 160) => z.string().trim().max(max).default('');

export const partySchema = z.object({
  companyName: text(),
  tradeName: text(),
  legalForm: text(80),
  capital: text(40),
  /** SIRET, et ville du RCS le cas échéant */
  registration: text(120),
  vatNumber: text(30),
  address: text(300),
  representative: text(120),
  role: text(80),
  email: text(200),
  phone: text(30),
});
export type Party = z.infer<typeof partySchema>;

export const VAT_MODES = ['ht', 'franchise', 'ttc'] as const;
export type VatMode = (typeof VAT_MODES)[number];

export const termsSchema = z.object({
  startDate: z.iso.date(),
  /** 0 = sans engagement */
  durationMonths: z.number().int().min(0).max(36),
  noticeDays: z.number().int().min(0).max(180),
  monthlyCents: z.number().int().min(0).max(10_000_000),
  setupCents: z.number().int().min(0).max(10_000_000),
  marketingCents: z.number().int().min(0).max(10_000_000),
  freeMonths: z.number().int().min(0).max(12),
  /** mois pendant lesquels les tarifs ne changent pas */
  priceLockMonths: z.number().int().min(0).max(36),
  feeFixedCents: z.number().int().min(0).max(500),
  feeBps: z.number().int().min(0).max(3000),
  specialClauses: text(3000),
});
export type Terms = z.infer<typeof termsSchema>;

/** Informations de Winorder et tarifs proposés par défaut. */
export const companySchema = partySchema.extend({
  /** ville du siège : lieu de signature et tribunal compétent */
  city: text(80),
  vatMode: z.enum(VAT_MODES).default('ht'),
  paymentTerms: z.string().trim().max(300).default('par virement bancaire, à réception de la facture'),
  defaults: z
    .object({
      monthlyCents: z.number().int().min(0).max(10_000_000),
      setupCents: z.number().int().min(0).max(10_000_000),
      freeMonths: z.number().int().min(0).max(12),
      durationMonths: z.number().int().min(0).max(36),
      noticeDays: z.number().int().min(0).max(180),
      priceLockMonths: z.number().int().min(0).max(36),
    })
    .default({ monthlyCents: 2900, setupCents: 30000, freeMonths: 0, durationMonths: 0, noticeDays: 30, priceLockMonths: 12 }),
});
export type Company = z.infer<typeof companySchema>;

export const contractSchema = z.object({
  provider: companySchema,
  client: partySchema,
  terms: termsSchema,
});
export type ContractData = z.infer<typeof contractSchema>;

export const CONTRACT_STATUS = {
  draft: ['Brouillon', 'neutral'],
  sent: ['Envoyé, à signer', 'warn'],
  signed: ['Signé', 'ok'],
  terminated: ['Résilié', 'danger'],
  cancelled: ['Annulé', 'neutral'],
} as const;
export type ContractStatus = keyof typeof CONTRACT_STATUS;

/** Passages autorisés d'un état à l'autre. */
export const NEXT_STATUS: Record<ContractStatus, ContractStatus[]> = {
  draft: ['sent', 'signed', 'cancelled'],
  sent: ['signed', 'cancelled'],
  signed: ['terminated'],
  terminated: [],
  cancelled: [],
};

/** Ce qui manque pour un contrat complet (affiché à l'opérateur ; la ligne reste à remplir à la main sur le PDF). */
export function missingFields(data: ContractData): string[] {
  const check = (who: string, p: Party) =>
    (
      [
        [p.companyName, 'nom ou raison sociale'],
        [p.address, 'adresse'],
        [p.registration, 'numéro SIRET'],
        [p.representative, 'nom du représentant'],
        [p.email, 'e-mail'],
      ] as const
    )
      .filter(([value]) => !value)
      .map(([, label]) => `${who} : ${label}`);
  return [...check('Winorder', data.provider), ...check('Restaurant', data.client), ...(data.provider.city ? [] : ['Winorder : ville du siège'])];
}

/** Ajoute des mois sans déborder (31 janvier + 1 mois = 28 ou 29 février). */
export function addMonths(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
