'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Carte avec un halo qui suit le curseur (effet discret, uniquement à la souris). */
export function Spot({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn('mk-spot', className)}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return;
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
      }}
    >
      {children}
    </div>
  );
}
