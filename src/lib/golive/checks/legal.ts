import { legalChecks, type LegalCheck } from '@/lib/legal/golive-checks';
import type { GoLiveCheck, GoLiveContext } from '../types';

/**
 * Contrôles légaux (fiche légale, médiateur, allergènes confirmés, origine des viandes, relecture) branchés au registre.
 * `legalChecks` calcule les cinq d'un coup : on mémorise le résultat par contexte pour ne le calculer qu'une fois par vérification.
 */
const cache = new WeakMap<GoLiveContext, Promise<LegalCheck[]>>();
const compute = (ctx: GoLiveContext) => {
  let p = cache.get(ctx);
  if (!p) {
    p = legalChecks(ctx.tenant.id);
    cache.set(ctx, p);
  }
  return p;
};

const make = (id: string, label: string, level: 'blocking' | 'warning'): GoLiveCheck => ({
  key: id,
  label,
  level,
  group: 'legal',
  run: async (ctx) => {
    const found = (await compute(ctx)).find((c) => c.id === id);
    if (!found) return { ok: true, detail: 'Rien à vérifier.' };
    return { ok: found.ok, detail: found.hint, short: found.short, href: found.ok ? undefined : found.href };
  },
});

export const legalSheetCheck = make('legal-sheet', 'Fiche légale du restaurant', 'blocking');
export const legalMediatorCheck = make('legal-mediator', 'Médiateur de la consommation', 'blocking');
export const allergensConfirmedCheck = make('allergens-confirmed', 'Allergènes confirmés', 'blocking');
export const meatOriginCheck = make('meat-origin', 'Origine des viandes', 'warning');
export const legalReviewedCheck = make('legal-reviewed', 'Textes légaux relus', 'warning');
