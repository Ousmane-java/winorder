'use client';

import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { btn, type ButtonKind } from './button-styles';
import { useSite } from '../../site-context';

/** « Commander » : propose sur place / à emporter (ou dit que le snack est fermé), puis mène à la carte. */
export function OrderButton({ kind = 'primary', children, className, arrow = true }: { kind?: ButtonKind; children: ReactNode; className?: string; arrow?: boolean }) {
  const { startOrder } = useSite();
  return (
    <button type="button" onClick={startOrder} className={btn(kind, className)}>
      {children}
      {arrow && <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />}
    </button>
  );
}
