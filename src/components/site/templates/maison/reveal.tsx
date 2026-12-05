'use client';

import { useEffect } from 'react';

/**
 * Apparition douce des blocs `.mz-rv` quand ils entrent à l'écran (une seule fois).
 * Sans script, ou si l'appareil demande moins d'animations, rien n'est caché : le contenu est toujours là.
 * Les blocs déjà visibles à l'arrivée sont marqués AVANT d'activer le masquage : aucun clignotement.
 */
export function SiteReveal() {
  useEffect(() => {
    const root = document.documentElement;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    const els = Array.from(document.querySelectorAll<HTMLElement>('.mz-rv'));
    const vh = window.innerHeight;
    for (const el of els) if (el.getBoundingClientRect().top < vh * 0.92) el.classList.add('in');
    root.classList.add('mz-rv-on');
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.06 },
    );
    els.filter((el) => !el.classList.contains('in')).forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      root.classList.remove('mz-rv-on');
    };
  }, []);
  return null;
}
