/**
 * Validations de la fiche légale d'un snack (fonctions pures, partagées entre le formulaire, le serveur et les tests).
 * Rien ici ne « devine » : une valeur douteuse est refusée avec un message clair.
 */

/** Garde uniquement les chiffres : « 123 456 789 00012 » → « 12345678900012 ». */
export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, '');
}

/** Clé de Luhn (utilisée par les SIREN et SIRET). */
export function luhnValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/**
 * SIRET : 14 chiffres, clé de Luhn valide.
 * Exception connue : certains établissements de La Poste (SIREN 356 000 000) ont des SIRET qui ne respectent pas la clé de Luhn
 * mais dont la somme des chiffres est un multiple de 5 : on accepte l'une OU l'autre règle pour ce SIREN.
 */
export function isValidSiret(raw: string): boolean {
  const d = digitsOnly(raw);
  if (d.length !== 14) return false;
  if (d.startsWith('356000000')) return luhnValid(d) || [...d].reduce((n, c) => n + Number(c), 0) % 5 === 0;
  return luhnValid(d);
}

/** Numéro de TVA intracommunautaire : code pays + 2 à 12 caractères (contrôle de forme, pas d'appel au service européen). */
export function isValidVat(raw: string): boolean {
  const v = raw.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}[0-9A-Z]{2,12}$/.test(v)) return false;
  if (v.startsWith('FR')) return /^FR[0-9A-Z]{2}[0-9]{9}$/.test(v);
  return true;
}

export function normalizeVat(raw: string): string {
  return raw.replace(/\s/g, '').toUpperCase();
}

/** Adresse e-mail raisonnable (pas de contrôle exhaustif de la RFC : on refuse surtout les fautes de frappe et l'injection d'en-têtes). */
export function isValidEmail(raw: string): boolean {
  if (raw.length > 200 || /[\u0000-\u001f\u007f\s<>(),;:\\"]/.test(raw)) return false;
  return /^[^@]+@[^@]+\.[^@.]{2,}$/.test(raw) && raw.indexOf('@') <= 64;
}

/** Adresse web : https uniquement, sans identifiants, sans caractères de contrôle ni espaces. */
export function isValidHttpsUrl(raw: string): boolean {
  if (raw.length > 300 || /[\u0000-\u001f\u007f\s]/.test(raw)) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.');
  } catch {
    return false;
  }
}

/** Téléphone : chiffres, +, espaces, points, tirets, parenthèses ; au moins 6 chiffres. */
export function isValidPhone(raw: string): boolean {
  return /^[+()\d .\-]{6,30}$/.test(raw) && digitsOnly(raw).length >= 6;
}

/** Texte « à une ligne » : pas de saut de ligne ni de caractère de contrôle. */
export function isSingleLine(raw: string): boolean {
  return !/[\u0000-\u001f\u007f]/.test(raw);
}
