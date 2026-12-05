import { cn } from '@/lib/utils';

const BASE = 'group inline-flex min-h-12 select-none items-center justify-center gap-2 rounded-btn px-7 text-[15px] font-bold transition duration-200 active:scale-[0.98]';

export const BUTTON_STYLES = {
  /** bouton plein de la couleur de la marque */
  primary: 'bg-accent text-accent-fg shadow-card hover:brightness-110',
  /** bouton en contour, sur photo ou fond sombre */
  ghostDark: 'border border-white/45 bg-white/10 text-white backdrop-blur-md hover:bg-white/20',
  /** bouton en contour, sur fond clair */
  outline: 'border border-ink/25 bg-transparent text-ink hover:border-ink hover:bg-ink/[0.04]',
} as const;

export type ButtonKind = keyof typeof BUTTON_STYLES;

export function btn(kind: ButtonKind, className?: string) {
  return cn(BASE, BUTTON_STYLES[kind], className);
}
