/**
 * Politique de double authentification (TOTP) : règles PURES, sans accès à la base (testables, faciles à relire).
 *
 *   - Comptes OPÉRATEUR (toi) : obligatoire en production.
 *   - Gérants : recommandée (bandeau) ; obligatoire si l'opérateur l'exige pour le snack (`managers` ou `all`).
 *   - Équipe : facultative ; obligatoire seulement avec `all`.
 *   - Quel que soit le réglage : un compte qui a activé la double authentification doit TOUJOURS la valider pour entrer.
 */

export type MfaRole = 'operator' | 'manager' | 'staff';
export type TenantMfaPolicy = 'off' | 'managers' | 'all';
/** `enforce` : les obligations s'appliquent (production). `off` : seulement la validation volontaire (développement local). */
export type MfaMode = 'enforce' | 'off';
export type MfaGate = 'ok' | 'enroll' | 'verify';

/** Réglage de l'environnement : `MFA_POLICY=enforce|off`. Par défaut, `enforce` en production et `off` en développement. */
export function mfaMode(env: { MFA_POLICY?: string; NODE_ENV?: string } = process.env): MfaMode {
  if (env.MFA_POLICY === 'enforce') return 'enforce';
  if (env.MFA_POLICY === 'off') return 'off';
  return env.NODE_ENV === 'production' ? 'enforce' : 'off';
}

export function parseTenantPolicy(value: unknown): TenantMfaPolicy {
  return value === 'managers' || value === 'all' ? value : 'off';
}

/** La double authentification est-elle OBLIGATOIRE pour ce rôle sur ce snack ? */
export function isMfaRequired(role: MfaRole, tenantPolicy: TenantMfaPolicy, mode: MfaMode): boolean {
  if (mode !== 'enforce') return false;
  if (role === 'operator') return true;
  if (role === 'manager') return tenantPolicy === 'managers' || tenantPolicy === 'all';
  return tenantPolicy === 'all';
}

/**
 * Que faire de cette session ?
 *  - `verify` : le compte a un facteur validé mais la session n'a pas encore passé le code → page de code.
 *  - `enroll` : la double authentification est obligatoire et le compte n'en a pas → page d'activation.
 */
export function mfaGate(input: { required: boolean; hasVerifiedFactor: boolean; level: 'aal1' | 'aal2' | null }): MfaGate {
  if (input.hasVerifiedFactor) return input.level === 'aal2' ? 'ok' : 'verify';
  return input.required ? 'enroll' : 'ok';
}
