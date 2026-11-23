'use client';

import type { ReactNode } from 'react';
import { useSite } from './site-context';

/** Bouton « Je passe ma commande » : ouvre le choix sur place / à emporter / livraison. */
export function OrderCta({ className, children }: { className?: string; children: ReactNode }) {
  const { startOrder } = useSite();
  return (
    <button type="button" onClick={startOrder} className={className}>
      {children}
    </button>
  );
}

/** Rappel du mode choisi, avec la possibilité de le changer, au-dessus de la carte. */
export function ModeChip() {
  const { mode, dict, openChooser } = useSite();
  if (!mode) return null;
  return (
    <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 pt-6 text-sm md:px-6">
      <span className="text-muted">{dict.mode.current} :</span>
      <strong className="font-bold">{mode === 'dine_in' ? dict.mode.dineIn : dict.mode.takeaway}</strong>
      <button type="button" onClick={openChooser} className="rounded-full border border-line px-3 py-1 font-bold text-accent transition hover:border-accent">
        {dict.mode.change}
      </button>
    </div>
  );
}
