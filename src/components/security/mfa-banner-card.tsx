'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ShieldAlert, X } from 'lucide-react';

const KEY = 'winorder:mfa-later';
const WEEK = 7 * 24 * 60 * 60 * 1000;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const snoozed = () => {
  try {
    return Date.now() - Number(window.localStorage.getItem(KEY) ?? 0) < WEEK;
  } catch {
    return false;
  }
};

/** Rappel discret : une ligne, et « plus tard » le range pour une semaine sur cet appareil. */
export function MfaBannerCard({ href }: { href: string }) {
  // côté serveur on ne sait pas s'il a été rangé : on ne l'affiche qu'une fois dans le navigateur (pas de clignotement)
  const hidden = useSyncExternalStore(subscribe, snoozed, () => true);
  if (hidden) return null;

  const later = () => {
    try {
      window.localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* stockage bloqué : le rappel reviendra */
    }
    listeners.forEach((l) => l());
  };

  return (
    <div role="note" className="mb-4 flex items-center gap-3 rounded-card border border-line bg-surface px-3.5 py-2.5 text-sm">
      <ShieldAlert className="size-5 shrink-0 text-warn" aria-hidden />
      <p className="min-w-0 flex-1 font-semibold">Protégez votre compte avec un code sur votre téléphone.</p>
      <Link href={href} className="shrink-0 rounded-full border border-line px-3 py-1.5 font-bold text-accent transition hover:border-accent">
        Activer
      </Link>
      <button type="button" onClick={later} aria-label="Me le rappeler plus tard" className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition hover:bg-ink/[0.06] hover:text-ink">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
