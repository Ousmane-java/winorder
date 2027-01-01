'use client';

import { useEffect, useState } from 'react';
import type { Locale } from '@/i18n/config';
import type { Dict } from '@/i18n/dictionaries';
import { DAY_KEYS, formatTimeString, localParts, type DayKey, type OpeningHours } from '@/lib/service';
import { cn } from '@/lib/utils';

/** Liste des horaires ; le jour en cours est mis en avant côté navigateur (la page elle-même reste en cache). */
export function HoursList({
  hours,
  timeZone,
  locale,
  dict,
}: {
  hours: OpeningHours;
  timeZone: string;
  locale: Locale;
  dict: Dict;
}) {
  const [today, setToday] = useState<DayKey | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- dépend de l'heure du visiteur
    setToday(localParts(new Date(), timeZone).day);
  }, [timeZone]);

  return (
    <ul className="divide-y divide-line">
      {DAY_KEYS.map((day) => {
        const ranges = hours[day] ?? [];
        return (
          <li
            key={day}
            className={cn('flex items-center justify-between gap-4 py-2.5 text-[15px]', today === day && 'font-bold text-accent-ink')}
          >
            <span>{dict.daysCap[day]}</span>
            <span className={cn('tabular-nums', ranges.length === 0 && 'text-muted')}>
              {ranges.length === 0
                ? dict.info.closedDay
                : ranges.map(([a, b]) => `${formatTimeString(a, locale)} – ${formatTimeString(b, locale)}`).join(' · ')}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
