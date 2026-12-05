import type { GoLiveCheck } from '../types';
import { allergenesCheck, carteCheck, photosCheck, prixCheck } from './carte';
import { gerantCheck, gerantConnecteCheck } from './comptes';
import { paiementCheck } from './paiement';
import { contactCheck, horairesCheck, logoCheck, modesCheck } from './service';
import { allergensConfirmedCheck, legalMediatorCheck, legalReviewedCheck, legalSheetCheck, meatOriginCheck } from './legal';

/**
 * LE REGISTRE. Pour ajouter un contrôle (fiche légale, origine des viandes, domaine, e-mails…) :
 *  1. écris un `GoLiveCheck` (clé unique, libellé, niveau, groupe, fonction `run` sur le contexte) dans un fichier de ce dossier ;
 *  2. ajoute-le au tableau ci-dessous. C'est tout : la console, l'admin du snack et la mise en ligne l'utilisent automatiquement.
 * Un contrôle « blocking » empêche la mise en ligne (sauf forçage avec raison) ; « warning » avertit seulement.
 */
export const GOLIVE_CHECKS: GoLiveCheck[] = [
  carteCheck,
  prixCheck,
  horairesCheck,
  modesCheck,
  gerantCheck,
  paiementCheck,
  allergenesCheck,
  contactCheck,
  gerantConnecteCheck,
  photosCheck,
  logoCheck,
  legalSheetCheck,
  legalMediatorCheck,
  allergensConfirmedCheck,
  meatOriginCheck,
  legalReviewedCheck,
];
