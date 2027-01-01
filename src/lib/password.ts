import { z } from 'zod';

/** Règle unique pour tous les mots de passe : 10 caractères minimum, avec majuscule, minuscule et chiffre. */
export const passwordSchema = z
  .string()
  .min(10, 'Au moins 10 caractères.')
  .max(100, '100 caractères maximum.')
  .regex(/[a-z]/, 'Ajoutez une lettre minuscule.')
  .regex(/[A-Z]/, 'Ajoutez une lettre majuscule.')
  .regex(/\d/, 'Ajoutez un chiffre.');

export const PASSWORD_HINT = '10 caractères minimum, avec une majuscule, une minuscule et un chiffre.';
