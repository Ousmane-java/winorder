import { cn } from '@/lib/utils';

/** Monogramme Winorder : un W en zigzag de ticket de caisse, avec le point « commande reçue ». */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 28" className={cn('h-6 w-auto', className)} fill="none" aria-hidden>
      <path d="M2 4 L9 24 L16 9 L23 24 L28 10" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="29" cy="5" r="2.6" fill="var(--m-signal)" />
    </svg>
  );
}

export function Logo({ className, byline }: { className?: string; byline?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <Mark />
      <span className="flex items-baseline gap-2 leading-none">
        <span className="mk-serif text-[1.45rem] tracking-tight">
          Win<span className="opacity-60">order</span>
        </span>
        {byline && <span className="hidden text-[11px] font-medium uppercase tracking-[0.16em] text-mk-muted sm:inline">{byline}</span>}
      </span>
    </span>
  );
}
