'use client';

import { useSyncExternalStore } from 'react';
import { Megaphone } from 'lucide-react';
import { loc, type Locale, type Localized } from '@/i18n/config';
import { localParts } from '@/lib/service';

const subscribe = () => () => {};

/**
 * Message du gérant affiché en haut du site (promo, délai exceptionnel…).
 * La date de fin est vérifiée dans le navigateur : la page peut être en cache, le bandeau disparaît quand même le bon jour.
 */
export function SiteNotice({ text, until, timezone, locale }: { text: Localized; until: string | null; timezone: string; locale: Locale }) {
  const visible = useSyncExternalStore(
    subscribe,
    () => !until || localParts(new Date(), timezone).ymd <= until,
    () => true,
  );
  if (!visible) return null;
  return (
    <div role="note" className="flex items-center justify-center gap-2 border-b border-accent/20 bg-accent-soft px-4 py-2.5 text-center text-sm font-semibold text-accent-ink">
      <Megaphone className="size-4 shrink-0" aria-hidden />
      <span>{loc(text, locale)}</span>
    </div>
  );
}
