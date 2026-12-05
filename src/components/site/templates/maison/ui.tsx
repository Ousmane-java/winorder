import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export { splitTitle } from '@/lib/design/title';

/** Titre en deux temps : « Bienvenue chez » + un mot en italique de la couleur de la marque (signature des sites officiels). */
export function Em({ children, onDark = false }: { children: ReactNode; onDark?: boolean }) {
  return <em className={cn('mz-em font-normal italic', onDark ? 'text-[var(--c-accent-light)]' : 'text-accent-ink')}>{children}</em>;
}

/** Surtitre en petites capitales (comme « NOS RÉALISATIONS » chez les sites de marque). */
export function Eyebrow({ children, className, onDark = false }: { children: ReactNode; className?: string; onDark?: boolean }) {
  return (
    <p className={cn('text-[0.72rem] font-bold uppercase tracking-[0.22em]', onDark ? 'text-[var(--c-accent-light)]' : 'text-accent-ink', className)}>{children}</p>
  );
}

/** En-tête de section : surtitre, grand titre à empattements avec un mot en italique, texte d'introduction. */
export function SectionHead({
  id,
  eyebrow,
  title,
  text,
  align = 'left',
  className,
  children,
}: {
  id?: string;
  eyebrow: string;
  title: { pre: string; em: string };
  text?: string;
  align?: 'left' | 'center';
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn('flex flex-col gap-6 md:flex-row md:items-end md:justify-between', align === 'center' && 'items-center text-center md:flex-col md:items-center', className)}>
      <div className={cn('max-w-2xl', align === 'center' && 'mx-auto')}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 id={id} className="heading mt-3 text-[clamp(2.1rem,5vw,3.6rem)] leading-[1.05]">
          {title.pre}
          <Em>{title.em}</Em>
        </h2>
        {text && <p className="mt-4 text-base leading-relaxed text-muted md:text-lg">{text}</p>}
      </div>
      {children}
    </div>
  );
}
