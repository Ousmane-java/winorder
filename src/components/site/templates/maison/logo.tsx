import { cn } from '@/lib/utils';

/** Logo du snack, ou son initiale sur la couleur de la marque. Dimensions fixées par le parent (aucun décalage de page). */
export function Logo({ name, url, className }: { name: string; url: string | null; className?: string }) {
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- logo servi par le stockage du snack
      <img src={url} alt="" width={96} height={96} className={cn('shrink-0 bg-surface object-cover', className)} />
    );
  }
  return (
    <span className={cn('heading grid shrink-0 place-items-center bg-accent text-accent-fg', className)} aria-hidden>
      {name.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}
