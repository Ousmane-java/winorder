import { isValidEmail, isValidHttpsUrl, isValidSiret } from './validate';
import type { PublicLegal } from './types';

/** Champs indispensables de la fiche légale (hors médiateur, contrôlé à part) et ce qui manque ou est invalide. */
export function legalSheetGaps(legal: PublicLegal): { missing: string[]; invalid: string[] } {
  const missing: string[] = [];
  const invalid: string[] = [];
  if (!legal.companyName.trim()) missing.push('Raison sociale');
  if (!legal.legalForm.trim()) missing.push('Forme juridique');
  if (!legal.siret) missing.push('SIRET');
  else if (!isValidSiret(legal.siret)) invalid.push('SIRET');
  if (!legal.headOfficeAddress.trim()) missing.push('Adresse du siège');
  if (!legal.contactEmail.trim()) missing.push('E-mail de contact');
  else if (!isValidEmail(legal.contactEmail)) invalid.push('E-mail de contact');
  if (!legal.publicationDirector.trim()) missing.push('Directeur de la publication');
  return { missing, invalid };
}

/** Le médiateur de la consommation est obligatoire pour vendre à des particuliers : nom + (site internet ou adresse). */
export function mediatorComplete(legal: PublicLegal): boolean {
  if (!legal.mediatorName.trim()) return false;
  return isValidHttpsUrl(legal.mediatorWebsite) || legal.mediatorAddress.trim() !== '';
}
