/**
 * Codes promo : règles et calcul de la remise.
 * Le navigateur s'en sert pour AFFICHER la remise ; le serveur la recalcule avec les mêmes fonctions
 * au moment de créer la commande : c'est lui qui fait foi.
 */

export type PromoKind = 'percent' | 'amount';

export type PromoRule = {
  kind: PromoKind;
  /** pourcentage (1 à 100) ou montant en centimes */
  value: number;
  minOrderCents: number;
};

/** « sauce-15 » → « SAUCE15 » : majuscules et chiffres uniquement, 3 à 20 caractères. */
export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
}

export const isValidCode = (code: string) => /^[A-Z0-9]{3,20}$/.test(code);

/** Remise en centimes pour ce sous-total (jamais plus que le sous-total). 0 si le minimum de commande n'est pas atteint. */
export function computeDiscount(rule: PromoRule, subtotalCents: number): number {
  if (subtotalCents <= 0 || subtotalCents < rule.minOrderCents) return 0;
  const raw = rule.kind === 'percent' ? Math.round((subtotalCents * rule.value) / 100) : rule.value;
  return Math.max(0, Math.min(raw, subtotalCents));
}

export type PromoRow = PromoRule & {
  active: boolean;
  startsOn: string | null;
  endsOn: string | null;
  maxUses: number | null;
  usesCount: number;
};

export type PromoVerdict = { ok: true } | { ok: false; reason: 'inactive' | 'not_started' | 'expired' | 'exhausted' | 'min_order' };

/** Le code est-il utilisable aujourd'hui (date du fuseau du snack, YYYY-MM-DD) pour ce sous-total ? */
export function judgePromo(row: PromoRow, subtotalCents: number, today: string): PromoVerdict {
  if (!row.active) return { ok: false, reason: 'inactive' };
  if (row.startsOn && today < row.startsOn) return { ok: false, reason: 'not_started' };
  if (row.endsOn && today > row.endsOn) return { ok: false, reason: 'expired' };
  if (row.maxUses !== null && row.usesCount >= row.maxUses) return { ok: false, reason: 'exhausted' };
  if (subtotalCents < row.minOrderCents) return { ok: false, reason: 'min_order' };
  return { ok: true };
}
