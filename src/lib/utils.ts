import clsx, { type ClassValue } from 'clsx';
import type { Locale } from '@/i18n/config';

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function formatPrice(cents: number, locale: Locale = 'fr'): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'currency',
    currency: 'EUR',
  }).format(cents / 100);
}

/** "+0,50 €" / "+€0.50" pour un supplément. */
export function formatSurcharge(cents: number, locale: Locale = 'fr'): string {
  return `+${formatPrice(cents, locale)}`;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-+|-+$)/g, '')
    .slice(0, 40);
}

/** Convertit "12,50" ou "12.5" en centimes. Renvoie null si invalide. */
export function parseEuroToCents(input: string): number | null {
  const normalized = input.trim().replace(/\s/g, '').replace(',', '.').replace('€', '');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(parseFloat(normalized) * 100);
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}
