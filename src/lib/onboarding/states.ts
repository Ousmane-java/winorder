/**
 * Cycle de vie d'un snack. Logique pure (aucun accès base) : testable et partagée par la console, l'admin et l'affichage.
 *
 *   brouillon → en configuration → prêt à vérifier → EN LIGNE ⇄ en pause → suspendu → archivé
 *
 * Seul « en ligne » rend le site public et accepte des commandes. La mise en ligne est TOUJOURS décidée par l'opérateur.
 * (« pending_review » est le nom en base de « prêt à vérifier ».)
 */

export const TENANT_STATES = ['draft', 'configuring', 'pending_review', 'live', 'paused', 'suspended', 'archived'] as const;
export type TenantState = (typeof TENANT_STATES)[number];

export const isTenantState = (v: unknown): v is TenantState => typeof v === 'string' && (TENANT_STATES as readonly string[]).includes(v);

type Tone = 'ok' | 'warn' | 'danger' | 'neutral' | 'accent';

export const STATE_INFO: Record<TenantState, { label: string; tone: Tone; hint: string }> = {
  draft: { label: 'Brouillon', tone: 'neutral', hint: 'Création en cours : rien n’est visible des clients.' },
  configuring: { label: 'En configuration', tone: 'neutral', hint: 'La carte, les photos et les réglages se préparent.' },
  pending_review: { label: 'Prêt à vérifier', tone: 'warn', hint: 'Tout est prêt : l’opérateur vérifie avant de publier.' },
  live: { label: 'En ligne', tone: 'ok', hint: 'Les clients voient la carte et peuvent commander.' },
  paused: { label: 'En pause', tone: 'warn', hint: 'Retiré temporairement : le site affiche « momentanément indisponible ».' },
  suspended: { label: 'Suspendu', tone: 'danger', hint: 'Retiré par Winorder (impayé, abus, demande du restaurant…).' },
  archived: { label: 'Archivé', tone: 'neutral', hint: 'Fermé définitivement : le restaurant n’apparaît plus nulle part.' },
};

export const stateLabel = (status: string): string => (isTenantState(status) ? STATE_INFO[status].label : status);

/** Transitions autorisées. Tout ce qui n'est pas listé est refusé. */
export const TRANSITIONS: Record<TenantState, readonly TenantState[]> = {
  draft: ['configuring', 'archived'],
  configuring: ['draft', 'pending_review', 'archived'],
  pending_review: ['configuring', 'live', 'archived'],
  live: ['paused', 'suspended'],
  paused: ['live', 'suspended', 'archived'],
  suspended: ['live', 'archived'],
  archived: ['configuring'],
};

/** Raison obligatoire : retirer un snack du public ou le fermer doit toujours laisser une trace compréhensible. */
const REASON_REQUIRED: ReadonlySet<TenantState> = new Set(['paused', 'suspended', 'archived']);

export const MIN_REASON_LENGTH = 5;
export const MAX_REASON_LENGTH = 300;

export type TransitionVerdict = { ok: true; needsReason: boolean; checksRequired: boolean } | { ok: false; error: string };

export function canTransition(from: string, to: string): TransitionVerdict {
  if (!isTenantState(from) || !isTenantState(to)) return { ok: false, error: 'État inconnu.' };
  if (from === to) return { ok: false, error: `Ce restaurant est déjà « ${STATE_INFO[to].label.toLowerCase()} ».` };
  if (!TRANSITIONS[from].includes(to)) {
    return { ok: false, error: `Passage impossible : de « ${STATE_INFO[from].label.toLowerCase()} » à « ${STATE_INFO[to].label.toLowerCase()} ».` };
  }
  return { ok: true, needsReason: REASON_REQUIRED.has(to), checksRequired: to === 'live' || to === 'pending_review' };
}

/** Raison valide ? (retourne le texte nettoyé ou un message d'erreur) */
export function cleanReason(raw: unknown, required: boolean): { ok: true; reason: string | null } | { ok: false; error: string } {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (!text) return required ? { ok: false, error: 'Indiquez une raison (elle est conservée dans l’historique).' } : { ok: true, reason: null };
  if (text.length < MIN_REASON_LENGTH) return { ok: false, error: `La raison est trop courte (${MIN_REASON_LENGTH} caractères minimum).` };
  if (text.length > MAX_REASON_LENGTH) return { ok: false, error: `La raison est trop longue (${MAX_REASON_LENGTH} caractères maximum).` };
  return { ok: true, reason: text };
}

/** États où le snack est visible et accepte des commandes. */
export const isOpenToPublic = (status: string): boolean => status === 'live';

/** Prochaines actions proposées à l'opérateur depuis un état (boutons de la console). */
export function nextActions(from: string): { to: TenantState; label: string; tone: 'primary' | 'secondary' | 'danger' }[] {
  if (!isTenantState(from)) return [];
  const label: Record<TenantState, string> = {
    draft: 'Revenir en brouillon',
    configuring: 'Passer en configuration',
    pending_review: 'Marquer « prêt à vérifier »',
    live: 'Mettre en ligne',
    paused: 'Mettre en pause',
    suspended: 'Suspendre',
    archived: 'Archiver',
  };
  const tone = (to: TenantState): 'primary' | 'secondary' | 'danger' => (to === 'live' ? 'primary' : to === 'suspended' || to === 'archived' ? 'danger' : 'secondary');
  return TRANSITIONS[from].map((to) => ({ to, label: from === 'archived' && to === 'configuring' ? 'Rouvrir en configuration' : from === 'suspended' && to === 'live' ? 'Rétablir en ligne' : from === 'paused' && to === 'live' ? 'Reprendre (remettre en ligne)' : label[to], tone: tone(to) }));
}

/** Message affiché aux clients sur l'adresse d'un snack qui n'est pas en ligne (jamais la raison interne). */
export function publicUnavailability(status: string): { kind: 'soon' | 'paused' | 'closed'; showName: boolean } | null {
  switch (status) {
    case 'draft':
    case 'configuring':
    case 'pending_review':
      return { kind: 'soon', showName: false };
    case 'paused':
      return { kind: 'paused', showName: true };
    case 'suspended':
    case 'archived':
      return { kind: 'closed', showName: false };
    default:
      return null;
  }
}
