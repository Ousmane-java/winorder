import type { MouseEvent } from 'react';

/** Clic sur un nom qui mène à la page où l'on est déjà : Next.js ne bouge pas, on remonte tout en haut nous-mêmes. */
export function scrollTopIfHere(e: MouseEvent, pathname: string, target: string) {
  if (pathname !== target || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  window.scrollTo({ top: 0, behavior });
}
