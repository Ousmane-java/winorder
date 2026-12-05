import { DAY_KEYS, localParts, type Closure, type DayKey, type OpeningHours } from '@/lib/service';

/**
 * Calculs d'heure PURS (sans base de données) pour les e-mails programmés, toujours dans le fuseau horaire du snack :
 * résumé du soir (après la fermeture), rappel du matin, rappels de fermeture exceptionnelle.
 */
export const DIGEST_DELAY_MINUTES = 20;
export const DIGEST_MAX_AGE_HOURS = 12;
export const MORNING_HOUR = 9;
export const CLOSURE_REMINDER_HOUR = 18;

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

export function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + n)).toISOString().slice(0, 10);
}

/** Jour de la semaine d'une date du calendrier (indépendant du fuseau : une date est une date). */
export function dayKeyOf(ymd: string): DayKey {
  const [y, m, d] = ymd.split('-').map(Number);
  const js = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay(); // 0 = dimanche
  return DAY_KEYS[(js + 6) % 7]!;
}

/** L'instant précis (UTC) où il est `minutes` minutes après minuit, à la date locale `ymd`, dans le fuseau `timeZone`. */
export function localToInstant(ymd: string, minutes: number, timeZone: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  const target = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) + minutes * 60_000;
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = localParts(new Date(guess), timeZone);
    const [py, pm, pd] = p.ymd.split('-').map(Number);
    const got = Date.UTC(py ?? 1970, (pm ?? 1) - 1, pd ?? 1) + p.minutes * 60_000;
    if (got === target) break;
    guess += target - got;
  }
  return new Date(guess);
}

export type ServiceWindow = { opensAt: Date; closesAt: Date };

/** Début de service et fermeture du jour `ymd` (une plage qui passe minuit se termine le lendemain) ; null si le snack n'ouvre pas ce jour-là. */
export function serviceWindow(hours: OpeningHours, timeZone: string, ymd: string): ServiceWindow | null {
  const ranges = hours[dayKeyOf(ymd)] ?? [];
  if (ranges.length === 0) return null;
  let opens: Date | null = null;
  let closes: Date | null = null;
  for (const [open, close] of ranges) {
    const o = toMinutes(open);
    const c = toMinutes(close);
    const start = localToInstant(ymd, o, timeZone);
    const end = c <= o ? localToInstant(addDaysYmd(ymd, 1), c, timeZone) : localToInstant(ymd, c, timeZone);
    if (!opens || start < opens) opens = start;
    if (!closes || end > closes) closes = end;
  }
  return opens && closes ? { opensAt: opens, closesAt: closes } : null;
}

export const closureCovers = (closures: Closure[], ymd: string): boolean => closures.some((c) => ymd >= c.from && ymd <= c.to);

/** Jours (date locale) dont le résumé du soir est dû maintenant : fermeture + 20 min passée, depuis moins de 12 h, jour non fermé exceptionnellement. */
export function digestsDue(hours: OpeningHours, closures: Closure[], timeZone: string, now: Date): string[] {
  const today = localParts(now, timeZone).ymd;
  const out: string[] = [];
  for (const ymd of [addDaysYmd(today, -1), today]) {
    if (closureCovers(closures, ymd)) continue;
    const w = serviceWindow(hours, timeZone, ymd);
    if (!w) continue;
    const due = w.closesAt.getTime() + DIGEST_DELAY_MINUTES * 60_000;
    if (now.getTime() >= due && now.getTime() - due <= DIGEST_MAX_AGE_HOURS * 3_600_000) out.push(ymd);
  }
  return out;
}

/** Date locale du jour si le rappel du matin est dû (à partir de 9 h, avant la fermeture, jour ouvré non fermé), sinon null. */
export function morningDue(hours: OpeningHours, closures: Closure[], timeZone: string, now: Date): string | null {
  const today = localParts(now, timeZone).ymd;
  if (closureCovers(closures, today)) return null;
  const w = serviceWindow(hours, timeZone, today);
  if (!w) return null;
  const at = localToInstant(today, MORNING_HOUR * 60, timeZone).getTime();
  return now.getTime() >= at && now.getTime() < w.closesAt.getTime() ? today : null;
}

export type ClosureReminder = { when: 'starts' | 'ends'; closure: Closure; reopen: string };

/**
 * Rappels de fermeture exceptionnelle, envoyés à partir de 18 h la veille :
 *  - « starts » : la fermeture commence demain ;
 *  - « ends » : la dernière journée de fermeture est demain (le snack rouvre le surlendemain). Une fermeture d'un seul jour n'a que « starts ».
 */
export function closureRemindersDue(closures: Closure[], timeZone: string, now: Date): ClosureReminder[] {
  const today = localParts(now, timeZone).ymd;
  const tomorrow = addDaysYmd(today, 1);
  const afterHour = localToInstant(today, CLOSURE_REMINDER_HOUR * 60, timeZone).getTime() <= now.getTime();
  if (!afterHour) return [];
  const out: ClosureReminder[] = [];
  for (const closure of closures) {
    if (closure.from === tomorrow) out.push({ when: 'starts', closure, reopen: addDaysYmd(closure.to, 1) });
    else if (closure.to === tomorrow && closure.from < tomorrow) out.push({ when: 'ends', closure, reopen: addDaysYmd(closure.to, 1) });
  }
  return out;
}
