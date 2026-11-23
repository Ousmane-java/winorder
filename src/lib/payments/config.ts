import 'server-only';

/**
 * Comment le paiement en ligne fonctionne sur CE serveur :
 * - `stripe` : clés Stripe présentes (carte, Apple Pay, Google Pay) ;
 * - `demo`   : PAYMENTS_MODE=demo, une fausse fenêtre de carte (développement et démonstration uniquement) ;
 * - `off`    : rien n'est configuré, le paiement en ligne est indisponible partout.
 */
export type PaymentsMode = 'stripe' | 'demo' | 'off';

export function paymentsMode(): PaymentsMode {
  if (process.env.STRIPE_SECRET_KEY) return 'stripe';
  if (process.env.PAYMENTS_MODE === 'demo') return 'demo';
  return 'off';
}

export const CURRENCY = 'eur';

/** Une commande payée en ligne mais jamais réglée disparaît au bout de ce délai. */
export const ONLINE_PAYMENT_WINDOW_MINUTES = 15;
