/** Raisons de pause proposées en un clic (affichées au client dans sa langue) ; un texte libre reste possible. */
export const PAUSE_REASONS = [
  { key: 'busy', fr: 'Beaucoup de commandes en cours : nous reprenons dans quelques minutes.', en: 'We’re very busy right now: we’ll be back in a few minutes.' },
  { key: 'stock', fr: 'Une rupture de stock nous oblige à suspendre les commandes un instant.', en: 'A stock shortage means we have to pause orders for a moment.' },
  { key: 'tech', fr: 'Un problème technique en cuisine : nous reprenons très vite.', en: 'We have a technical issue in the kitchen: we’ll be back very soon.' },
  { key: 'closed', fr: 'Fermeture exceptionnelle aujourd’hui. Merci de votre compréhension.', en: 'Exceptionally closed today. Thank you for your understanding.' },
] as const;
