/** Commission de Winorder sur un paiement en ligne : pourcentage et/ou montant fixe par commande. */

/** Jamais plus que le paiement : il reste au moins 1 centime au snack. */
export function platformFee(amountCents: number, feeBps: number, fixedCents: number): number {
  return Math.max(0, Math.min(Math.round((amountCents * feeBps) / 10_000) + fixedCents, amountCents - 1));
}

const number = (n: number, digits = 0) => n.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: 2 });

/** « 1,00 € par commande », « 5 % », « 5 % + 0,50 € par commande » ou « aucune ». */
export function feeLabel(feeBps: number, fixedCents: number): string {
  const parts = [feeBps > 0 ? `${number(feeBps / 100)} %` : null, fixedCents > 0 ? `${number(fixedCents / 100, 2)} € par commande` : null];
  return parts.filter(Boolean).join(' + ') || 'aucune';
}
