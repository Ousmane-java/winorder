import { z } from 'zod';
import { DAY_KEYS } from '@/lib/service';
import { isSafeHttpsUrl } from '@/lib/data/delivery';
import { validateSlug } from './slug';
import { THEME_TEMPLATE_KEYS } from './templates';

/** Les étapes de l'assistant de création d'un snack (dans l'ordre). Le snack existe dès la première : reprise possible. */
export const WIZARD_STEPS = ['identity', 'contact', 'template', 'hours', 'manager', 'review'] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];
export const isWizardStep = (v: unknown): v is WizardStep => typeof v === 'string' && (WIZARD_STEPS as readonly string[]).includes(v);

export const STEP_INFO: Record<WizardStep, { title: string; hint: string }> = {
  identity: { title: 'Le restaurant', hint: 'Son nom et son adresse web.' },
  contact: { title: 'Contact', hint: 'Adresse, téléphone, langue. Affichés sur son site.' },
  template: { title: 'Carte et apparence', hint: 'Le point de départ de la carte et de l’allure du site.' },
  hours: { title: 'Horaires et services', hint: 'Quand il ouvre, comment on commande et on paie.' },
  manager: { title: 'Gérant', hint: 'La personne qui gérera ce restaurant au quotidien.' },
  review: { title: 'Vérification', hint: 'Ce qui reste à faire avant la mise en ligne.' },
};

export const nextStep = (s: WizardStep): WizardStep => WIZARD_STEPS[Math.min(WIZARD_STEPS.indexOf(s) + 1, WIZARD_STEPS.length - 1)]!;

const text = (max: number) => z.string().trim().max(max);

export const identitySchema = z.object({
  name: z.string().trim().min(1, 'Le nom est obligatoire.').max(80, 'Le nom est limité à 80 caractères.'),
  slug: z.string().trim().superRefine((v, ctx) => {
    const r = validateSlug(v);
    if (!r.ok) ctx.addIssue({ code: 'custom', message: r.error });
  }),
});

const validZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

export const contactSchema = z.object({
  phone: text(30).refine((v) => v === '' || /^[+\d\s().-]{6,30}$/.test(v), 'Numéro de téléphone invalide.'),
  address: text(160),
  instagram: text(40).refine((v) => v === '' || /^@?[A-Za-z0-9._]{1,30}$/.test(v), 'Compte Instagram invalide (ex. @monrestaurant).'),
  mapsUrl: z.union([z.literal(''), text(300).refine((v) => isSafeHttpsUrl(v), 'Le lien du plan doit commencer par https://')]),
  defaultLocale: z.enum(['fr', 'en']),
  timezone: text(60).refine(validZone, 'Fuseau horaire inconnu.'),
});

export const templateSchema = z.object({
  menuTemplate: z.enum(['snack', 'empty']),
  themeTemplate: z.string().refine((v) => (THEME_TEMPLATE_KEYS as readonly string[]).includes(v), 'Gabarit de design inconnu.'),
});

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide.');
const hoursShape = Object.fromEntries(DAY_KEYS.map((d) => [d, z.array(z.tuple([time, time])).max(3, 'Trois plages au maximum par jour.')])) as Record<
  (typeof DAY_KEYS)[number],
  z.ZodArray<z.ZodTuple<[typeof time, typeof time]>>
>;

export const hoursSchema = z
  .object({
    openingHours: z.object(hoursShape),
    acceptTakeaway: z.boolean(),
    acceptDineIn: z.boolean(),
    payCounterEnabled: z.boolean(),
    payOnlineEnabled: z.boolean(),
    prepMinutes: z.number().int().min(1, 'Au moins 1 minute.').max(180, '3 heures au maximum.'),
  })
  .superRefine((v, ctx) => {
    if (!v.acceptTakeaway && !v.acceptDineIn) ctx.addIssue({ code: 'custom', path: ['acceptTakeaway'], message: 'Activez au moins un mode : à emporter ou sur place.' });
    if (!v.payCounterEnabled && !v.payOnlineEnabled) ctx.addIssue({ code: 'custom', path: ['payCounterEnabled'], message: 'Activez au moins un moyen de paiement.' });
    if (!DAY_KEYS.some((d) => v.openingHours[d].length > 0)) ctx.addIssue({ code: 'custom', path: ['openingHours'], message: 'Renseignez au moins un jour d’ouverture.' });
  });

export const managerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Adresse e-mail invalide.').max(120),
});

export type IdentityInput = z.infer<typeof identitySchema>;
export type ContactInput = z.infer<typeof contactSchema>;
export type TemplateInput = z.infer<typeof templateSchema>;
export type HoursInput = z.infer<typeof hoursSchema>;
export type ManagerInput = z.infer<typeof managerSchema>;

/** Horaires de départ proposés par l'assistant : tous les jours, 11 h – 22 h. */
export const DEFAULT_HOURS = Object.fromEntries(DAY_KEYS.map((d) => [d, [['11:00', '22:00']] as [string, string][]])) as Record<(typeof DAY_KEYS)[number], [string, string][]>;
