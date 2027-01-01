'use client';

import type { MouseEvent, ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSite } from '../../site-context';

/**
 * Lien à l'intérieur du site du restaurant (`path` : '' pour l'accueil, '#menu', '/cgv'…).
 * Vers l'accueil ou une de ses sections alors qu'on y est déjà, un lien Next.js peut ne rien faire
 * (même adresse : la position est gardée) : on fait défiler nous-mêmes, tout en haut pour le nom.
 */
export function SiteLink({ path = '', className, label, onClick, children }: { path?: string; className?: string; label?: string; onClick?: () => void; children: ReactNode }) {
  const { href } = useSite();
  const pathname = usePathname();
  const home = href();

  const go = (e: MouseEvent) => {
    onClick?.();
    const section = path.startsWith('#') ? path.slice(1) : null;
    // ouvrir dans un nouvel onglet reste possible
    if ((path !== '' && section === null) || pathname !== home || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const target = section ? document.getElementById(section) : null;
    if (section && !target) return;
    e.preventDefault();
    window.history.replaceState(null, '', home + path);
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (target) target.scrollIntoView({ behavior, block: 'start' });
    else window.scrollTo({ top: 0, behavior });
  };

  return (
    <Link href={href(path)} aria-label={label} onClick={go} className={className}>
      {children}
    </Link>
  );
}
