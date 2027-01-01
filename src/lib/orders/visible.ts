/**
 * Ce que le snack (et Winorder) voit d’une commande.
 * Une commande « en ligne » jamais réglée n’existe pas encore pour eux : le client est sur l’écran de paiement, ou il est parti.
 * Elle apparaît dès que le paiement est validé (ou dès que le client choisit de payer au comptoir).
 * Les commandes « au comptoir » sont toujours visibles : il faut justement les encaisser.
 */
export const SNACK_VISIBLE = 'payment_method.eq.counter,payment_status.neq.unpaid';
