import { activeClosure, localParts, openStatus, type Closure, type OpeningHours } from './service';

/**
 * « Commander pour plus tard » : calcul des créneaux disponibles, dans le fuseau horaire du snack.
 * Fonctions pures (aucun accès à la base) : le MÊME calcul sert à afficher les créneaux et à les revérifier côté serveur.
 */

/** On ne propose jamais plus loin que ça (pas de jours futurs au début). */
export const SCHEDULE_HORIZON_MINUTES = 12 * 60;

export type Slot = {
  /** début du créneau, en UTC (ISO) */
  start: string;
  /** commandes déjà prises sur ce créneau */
  used: number;
  /** plein : la capacité est atteinte */
  full: boolean;
};

export type SlotInput = {
  now: Date;
  timeZone: string;
  hours: OpeningHours;
  closures: Closure[];
  slotMinutes: number;
  /** délai minimum entre maintenant et le premier créneau */
  minLeadMinutes: number;
  /** commandes maximum par créneau ; 0 = pas de limite */
  capacity: number;
  /** commandes actives par début de créneau (ISO UTC) */
  usage: Record<string, number>;
};

const MINUTE = 60_000;

/** Les créneaux encore réservables aujourd'hui : dans les horaires, hors fermeture exceptionnelle, jamais dans le passé. */
export function computeSlots(input: SlotInput): Slot[] {
  const { now, timeZone, slotMinutes, minLeadMinutes, capacity } = input;
  if (slotMinutes < 5) return [];

  // premier créneau : maintenant + délai minimum, arrondi AU HAUT sur la grille de l'horloge locale du snack
  const earliest = new Date(Math.ceil((now.getTime() + minLeadMinutes * MINUTE) / MINUTE) * MINUTE);
  const localMinutes = localParts(earliest, timeZone).minutes;
  const wait = (slotMinutes - (localMinutes % slotMinutes)) % slotMinutes;
  let t = earliest.getTime() + wait * MINUTE;

  const today = localParts(now, timeZone).ymd;
  const limit = now.getTime() + SCHEDULE_HORIZON_MINUTES * MINUTE;
  const slots: Slot[] = [];

  for (; t <= limit && slots.length < 96; t += slotMinutes * MINUTE) {
    const at = new Date(t);
    const local = localParts(at, timeZone);
    // aujourd'hui, ou la suite d'un service qui passe minuit (avant 6 h) ; jamais les jours suivants
    const sameService = local.ymd === today || (local.ymd > today && local.minutes < 6 * 60);
    if (!sameService) break;
    if (activeClosure(input.closures, timeZone, at)) continue;
    if (!openStatus(input.hours, timeZone, at).isOpen) continue;
    const iso = at.toISOString();
    const used = input.usage[iso] ?? 0;
    slots.push({ start: iso, used, full: capacity > 0 && used >= capacity });
  }
  return slots;
}

/** Jusqu'où chercher le prochain jour d'ouverture pour une commande à l'avance. */
export const PREORDER_HORIZON_DAYS = 7;

/**
 * Snack FERMÉ : les créneaux de son prochain jour d'ouverture (aujourd'hui plus tard, demain, ou après une fermeture).
 * Le premier créneau laisse au snack le temps de préparer après avoir ouvert (délai minimum).
 */
export function computePreorderSlots(input: SlotInput): Slot[] {
  const { now, timeZone, slotMinutes, minLeadMinutes, capacity } = input;
  // sans horaires renseignés, aucune heure à proposer
  if (slotMinutes < 5 || !openStatus(input.hours, timeZone, now).hasHours) return [];
  const isOpenAt = (at: Date) => !activeClosure(input.closures, timeZone, at) && openStatus(input.hours, timeZone, at).isOpen;

  const earliest = new Date(Math.ceil((now.getTime() + minLeadMinutes * MINUTE) / MINUTE) * MINUTE);
  const wait = (slotMinutes - (localParts(earliest, timeZone).minutes % slotMinutes)) % slotMinutes;
  const limit = now.getTime() + PREORDER_HORIZON_DAYS * 24 * 60 * MINUTE;
  const slots: Slot[] = [];
  let serviceDay: string | null = null;

  for (let t = earliest.getTime() + wait * MINUTE; t <= limit && slots.length < 288; t += slotMinutes * MINUTE) {
    const at = new Date(t);
    const local = localParts(at, timeZone);
    // un seul jour d'ouverture proposé (avec la suite d'un service qui passe minuit, avant 6 h)
    if (serviceDay && local.ymd !== serviceDay && local.minutes >= 6 * 60) break;
    if (!isOpenAt(at) || !isOpenAt(new Date(t - minLeadMinutes * MINUTE))) continue;
    serviceDay ??= local.ymd;
    const iso = at.toISOString();
    const used = input.usage[iso] ?? 0;
    slots.push({ start: iso, used, full: capacity > 0 && used >= capacity });
  }
  return slots;
}

/** Moyens de paiement d'une commande passée quand le snack est fermé ; `null` = pas de commande à l'avance. */
export function preorderPayments(s: {
  preorderEnabled: boolean;
  preorderCounterAllowed: boolean;
  payOnlineEnabled: boolean;
  payCounterEnabled: boolean;
}): { online: boolean; counter: boolean } | null {
  const online = s.payOnlineEnabled;
  const counter = s.preorderCounterAllowed && s.payCounterEnabled;
  return s.preorderEnabled && (online || counter) ? { online, counter } : null;
}

/** Ce créneau fait-il partie de ceux que le serveur propose en ce moment (donc dans les horaires, pas dans le passé) ? */
export function findSlot(slots: Slot[], startIso: string): Slot | undefined {
  const ms = Date.parse(startIso);
  if (!Number.isFinite(ms)) return undefined;
  return slots.find((s) => Date.parse(s.start) === ms);
}

/**
 * Sur l'écran de service, une commande pour plus tard reste « À venir » jusqu'à X minutes avant l'heure demandée,
 * puis elle rejoint les commandes à préparer.
 */
export function isUpcoming(scheduledFor: string | null, nowMs: number, releaseMinutes: number): boolean {
  if (!scheduledFor) return false;
  return Date.parse(scheduledFor) - releaseMinutes * MINUTE > nowMs;
}

/** Une commande payée en ligne peut être annulée par le client : dans la courte fenêtre qui suit le paiement, ou tant qu'elle est encore « à venir ». */
export function onlineCancelOpen(input: {
  paidAt: string | null;
  scheduledFor: string | null;
  nowMs: number;
  windowMinutes: number;
  releaseMinutes: number;
}): boolean {
  if (input.paidAt && input.windowMinutes > 0 && input.nowMs <= Date.parse(input.paidAt) + input.windowMinutes * MINUTE) return true;
  return isUpcoming(input.scheduledFor, input.nowMs, input.releaseMinutes);
}

/** « Rien » ou un numéro/lettre de table propre : 1 à 10 caractères (lettres, chiffres, espace, tiret). */
export function cleanTableLabel(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().replace(/\s+/g, ' ');
  return /^[A-Za-z0-9 -]{1,10}$/.test(v) ? v : null;
}
