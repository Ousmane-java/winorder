'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

type SheetProps = {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  /** bottom : feuille depuis le bas (modale centrée sur grand écran) ; right : tiroir à droite */
  variant?: 'bottom' | 'right' | 'builder';
  closeLabel?: string;
  className?: string;
};

/**
 * Fenêtre modale accessible : Échap pour fermer, fond verrouillé, focus capturé.
 * Rendue DANS la page (pas de portail) pour hériter des variables de thème du snack.
 */
export function Sheet({ open, onClose, label, children, variant = 'bottom', closeLabel = 'Fermer', className }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    previouslyFocused.current = document.activeElement;
    document.body.classList.add('scroll-locked');
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('scroll-locked');
      window.removeEventListener('keydown', onKey);
      (previouslyFocused.current as HTMLElement | null)?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50" role="presentation">
      <div className="anim-fade absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={cn(
          'anim-sheet absolute flex flex-col overflow-hidden bg-bg text-ink shadow-2xl outline-none',
          variant === 'bottom' &&
            'inset-x-0 bottom-0 max-h-[94dvh] rounded-t-sheet md:inset-auto md:left-1/2 md:top-1/2 md:max-h-[88dvh] md:w-full md:max-w-xl md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-sheet',
          variant === 'right' && 'inset-y-0 right-0 w-full max-w-md md:rounded-l-sheet',
          variant === 'builder' &&
            'inset-x-0 bottom-0 top-8 rounded-t-sheet md:inset-auto md:left-1/2 md:top-1/2 md:h-[min(44rem,92dvh)] md:w-[min(64rem,94vw)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-sheet',
          className,
        )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="absolute right-3 top-3 z-20 grid size-11 place-items-center rounded-full bg-surface/95 text-ink shadow-card ring-1 ring-line backdrop-blur transition hover:bg-surface"
        >
          <X className="size-5" aria-hidden />
        </button>
        {children}
      </div>
    </div>
  );
}
