/**
 * Horaires d'ouverture et estimation du délai de retrait.
 * Tout le calcul est fait dans le fuseau horaire du snack.
 */

export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type DayKey = (typeof DAY_KEYS)[number];

/** { "mon": [["11:00","23:00"]], "tue": [] ... } — une plage peut passer minuit ("18:00","02:00"). */
export type OpeningHours = Partial<Record<DayKey, [string, string][]>>;

const WEEKDAY_TO_KEY: Record<string, DayKey> = {
  Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat', Sun: 'sun',
};

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function localParts(date: Date, timeZone: string): { day: DayKey; minutes: number; ymd: string } {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    day: WEEKDAY_TO_KEY[parts.weekday as string] ?? 'mon',
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

/** Date "métier" du jour (YYYY-MM-DD) dans le fuseau du snack — sert à numéroter les commandes. */
export function businessDate(now: Date, timeZone: string): string {
  return localParts(now, timeZone).ymd;
}

/** Fermeture exceptionnelle (congés, travaux, jour férié) : dates du fuseau du snack, bornes incluses. */
export type Closure = { from: string; to: string; reason: { fr: string; en?: string } | null };

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function parseClosures(raw: unknown): Closure[] {
  if (!Array.isArray(raw)) return [];
  const out: Closure[] = [];
  for (const item of raw.slice(0, 24)) {
    const c = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    if (typeof c.from !== 'string' || typeof c.to !== 'string' || !YMD.test(c.from) || !YMD.test(c.to) || c.to < c.from) continue;
    const r = c.reason && typeof c.reason === 'object' ? (c.reason as Record<string, unknown>) : null;
    const fr = r && typeof r.fr === 'string' ? r.fr.trim().slice(0, 80) : '';
    const en = r && typeof r.en === 'string' && r.en.trim() ? r.en.trim().slice(0, 80) : undefined;
    out.push({ from: c.from, to: c.to, reason: fr ? { fr, ...(en ? { en } : {}) } : null });
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

/** La fermeture en cours à cet instant (dans le fuseau du snack), s'il y en a une. */
export function activeClosure(closures: Closure[], timeZone: string, now: Date): Closure | null {
  const today = localParts(now, timeZone).ymd;
  return closures.find((c) => c.from <= today && today <= c.to) ?? null;
}

/** « 24 décembre » / « 24 December » à partir d'une date YYYY-MM-DD (sans décalage de fuseau). */
export function formatYmd(ymd: string, locale: 'fr' | 'en', addDays = 0): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + addDays));
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(date);
}

export type OpenStatus =
  | { hasHours: false; isOpen: true }
  | { hasHours: true; isOpen: true; closesAt: string }
  | { hasHours: true; isOpen: false; next: { day: DayKey; time: string; dayOffset: number } | null };

export function openStatus(hours: OpeningHours, timeZone: string, now: Date): OpenStatus {
  const hasAny = DAY_KEYS.some((d) => (hours[d] ?? []).length > 0);
  if (!hasAny) return { hasHours: false, isOpen: true };

  const { day, minutes } = localParts(now, timeZone);
  const dayIndex = DAY_KEYS.indexOf(day);
  const prevDay = DAY_KEYS[(dayIndex + 6) % 7]!;

  // Plage d'hier qui déborde après minuit
  for (const [open, close] of hours[prevDay] ?? []) {
    if (toMinutes(close) <= toMinutes(open) && minutes < toMinutes(close)) {
      return { hasHours: true, isOpen: true, closesAt: close };
    }
  }
  // Plages d'aujourd'hui
  for (const [open, close] of hours[day] ?? []) {
    const o = toMinutes(open);
    const c = toMinutes(close);
    if (c > o && minutes >= o && minutes < c) return { hasHours: true, isOpen: true, closesAt: close };
    if (c <= o && minutes >= o) return { hasHours: true, isOpen: true, closesAt: close };
  }

  // Prochaine ouverture (aujourd'hui plus tard, puis les jours suivants)
  for (let offset = 0; offset < 8; offset++) {
    const key = DAY_KEYS[(dayIndex + offset) % 7]!;
    const ranges = [...(hours[key] ?? [])].sort((a, b) => toMinutes(a[0]) - toMinutes(b[0]));
    for (const [open] of ranges) {
      if (offset > 0 || toMinutes(open) > minutes) {
        return { hasHours: true, isOpen: false, next: { day: key, time: open, dayOffset: offset } };
      }
    }
  }
  return { hasHours: true, isOpen: false, next: null };
}

export type EstimateInput = {
  now: Date;
  prepMinutes: number;
  extraMinutesPerOrder: number;
  rushExtraMinutes: number;
  /** commandes payées et encore en préparation */
  queueCount: number;
};

/** Heure de retrait annoncée : toujours arrondie vers le HAUT à 5 minutes (mieux vaut être en avance). */
export function estimateReady(input: EstimateInput): { readyAt: Date; minutes: number } {
  const minutes = input.prepMinutes + input.extraMinutesPerOrder * input.queueCount + input.rushExtraMinutes;
  const target = new Date(input.now.getTime() + minutes * 60_000);
  const fiveMin = 5 * 60_000;
  const readyAt = new Date(Math.ceil(target.getTime() / fiveMin) * fiveMin);
  return { readyAt, minutes: Math.round((readyAt.getTime() - input.now.getTime()) / 60_000) };
}

export type KitchenEstimateInput = EstimateInput & {
  /** temps de préparation moyen réellement observé ces dernières heures (minutes), s'il y a assez de commandes */
  observedMinutes: number | null;
};

export type KitchenEstimate = {
  readyAt: Date;
  minutes: number;
  /** fourchette annoncée (arrondie aux 5 minutes) */
  from: Date;
  to: Date;
  /** vrai quand la cuisine est chargée : on annonce « entre 12h15 et 12h30 » plutôt qu'une heure unique */
  showRange: boolean;
};

const roundUp5 = (ms: number) => Math.ceil(ms / (5 * 60_000)) * 5 * 60_000;

/**
 * Estimation selon la CHARGE de la cuisine : délai de base (mélangé avec le temps réellement observé, sans jamais
 * être trop optimiste), plus un supplément par commande en préparation, plus le coup de feu réglé par l'équipe.
 */
export function estimateKitchen(input: KitchenEstimateInput): KitchenEstimate {
  const prep = Math.max(0, input.prepMinutes);
  const observed = input.observedMinutes;
  const base = observed === null ? prep : Math.round(Math.min(Math.max(0.6 * observed + 0.4 * prep, 0.75 * prep), 2 * prep));
  const minutes = base + input.extraMinutesPerOrder * input.queueCount + input.rushExtraMinutes;
  const target = input.now.getTime() + minutes * 60_000;
  const readyAt = new Date(roundUp5(target));
  const spread = Math.max(5, Math.round(minutes * 0.2));
  const from = new Date(Math.max(roundUp5(input.now.getTime() + (minutes - spread) * 60_000), input.now.getTime()));
  let to = new Date(roundUp5(target + spread * 60_000));
  if (to.getTime() <= from.getTime()) to = new Date(from.getTime() + 5 * 60_000);
  const showRange = input.queueCount > 0 || input.rushExtraMinutes > 0;
  return { readyAt, minutes: Math.round((readyAt.getTime() - input.now.getTime()) / 60_000), from, to, showRange };
}

export function formatClock(date: Date, timeZone: string, locale: 'fr' | 'en'): string {
  const text = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  return locale === 'fr' ? text.replace(':', 'h') : text;
}

/** Le jour, en mots : « aujourd’hui », « demain », « lundi 4 janvier ». */
export function formatDay(date: Date, timeZone: string, locale: 'fr' | 'en', now: Date = new Date()): string {
  const day = localParts(date, timeZone).ymd;
  const today = localParts(now, timeZone).ymd;
  if (day === today) return locale === 'en' ? 'today' : 'aujourd’hui';
  const tomorrow = new Date(`${today}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  if (day === tomorrow.toISOString().slice(0, 10)) return locale === 'en' ? 'tomorrow' : 'demain';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(date);
}

/** Une heure avec son jour quand ce n'est pas aujourd'hui : « 12h30 », « demain à 12h30 », « lundi 4 janvier à 12h30 ». */
export function formatWhen(date: Date, timeZone: string, locale: 'fr' | 'en', now: Date = new Date()): string {
  const clock = formatClock(date, timeZone, locale);
  if (localParts(date, timeZone).ymd === localParts(now, timeZone).ymd) return clock;
  return `${formatDay(date, timeZone, locale, now)} ${locale === 'en' ? 'at' : 'à'} ${clock}`;
}

export function formatTimeString(hhmm: string, locale: 'fr' | 'en'): string {
  return locale === 'fr' ? hhmm.replace(':', 'h') : hhmm;
}

/** Date du jour (YYYY-MM-DD) dans le fuseau du snack. */
export function todayIn(timeZone: string): string {
  return businessDate(new Date(), timeZone);
}

/** Au-delà de ce silence, l’écran de service est considéré comme coupé (il donne un signe de vie toutes les 10 s,
 *  et au moins une fois par minute même quand l’onglet est en arrière-plan). */
export const SCREEN_SILENCE_MS = 2 * 60_000;
