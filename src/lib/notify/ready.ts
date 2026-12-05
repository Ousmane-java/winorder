import 'server-only';

/**
 * Prévenir le client quand sa commande est prête, AUTREMENT que par la page de suivi (son, vibration, notification du navigateur).
 * Interface prête pour un envoi par SMS (option payante par snack, plus tard) : aucun SMS n'est envoyé aujourd'hui.
 * Pour l'activer : écrire un `ReadyNotifier` (fournisseur SMS), le choisir dans `getReadyNotifier`, et l'appeler quand
 * l'équipe marque une commande « prête » (src/app/actions/service.ts). Ne jamais bloquer le service si l'envoi échoue.
 */
export type ReadyNotice = {
  orderId: string;
  tenantSlug: string;
  orderNumber: number;
  customerName: string;
  /** numéro saisi par le client (facultatif) : jamais enregistré ailleurs que sur la commande */
  phone: string | null;
  locale: 'fr' | 'en';
};

export interface ReadyNotifier {
  readonly name: string;
  notify(notice: ReadyNotice): Promise<void>;
}

/** Ne fait rien : la page de suivi du client se charge de l'alerte. */
export const noopReadyNotifier: ReadyNotifier = {
  name: 'none',
  async notify() {
    /* aucun envoi */
  },
};

export function getReadyNotifier(): ReadyNotifier {
  return noopReadyNotifier;
}
