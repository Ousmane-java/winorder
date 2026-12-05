import { extractAddress } from './address';

export type EmailMode = 'log' | 'resend';

/** « log » (défaut) : rien n'est envoyé, l'e-mail est seulement enregistré dans le journal (développement). « resend » : envoi réel. */
export function emailMode(): EmailMode {
  return process.env.EMAIL_MODE?.trim().toLowerCase() === 'resend' ? 'resend' : 'log';
}

export type ResendConfig = { apiKey: string; from: string };

/** Configuration d'envoi réel ; null si la clé ou l'adresse d'envoi manque ou est invalide. */
export function resendConfig(): ResendConfig | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from || !extractAddress(from)) return null;
  return { apiKey, from };
}

/** Adresse publique du site (liens des e-mails), fixée côté serveur, jamais lue dans une requête. */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3210').replace(/\/$/, '');
}

export const LIMITS = {
  /** e-mails par snack et par heure glissante (hors e-mails de compte) */
  perTenantPerHour: 60,
  /** e-mails par destinataire et par jour glissant */
  perRecipientPerDay: 20,
  /** tentatives d'envoi avant d'abandonner */
  maxAttempts: 6,
  /** attente avant la tentative suivante (minutes), selon le nombre de tentatives déjà faites */
  backoffMinutes: [1, 5, 30, 120, 720] as number[],
  /** conservation du journal (jours) : l'adresse du destinataire est une donnée personnelle */
  retentionDays: 90,
} as const;
