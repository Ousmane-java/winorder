'use client';

import { useState } from 'react';
import Link from 'next/link';
import { scrollTopIfHere } from '@/lib/scroll-top';
import { usePathname } from 'next/navigation';
import { ArrowLeftRight, ExternalLink, LifeBuoy, LogOut, Menu, MonitorSmartphone, Store, UserCircle, X } from 'lucide-react';
import { signOut } from '@/app/actions/auth';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/field';
import { adminSections, isSectionActive } from './sections';

type Role = 'operator' | 'manager' | 'staff';

export function AdminNav({
  slug,
  name,
  status,
  role,
  email,
  multi,
  supportUnread = 0,
}: {
  slug: string;
  name: string;
  status: string;
  role: Role;
  email: string;
  multi: boolean;
  supportUnread?: number;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const operator = role === 'operator';
  const sections = adminSections(slug, operator);
  // « Lancer le service » et les cinq entrées en haut ; le reste, plus discret, en bas.
  // Quand Winorder ouvre un snack, seule « Aide et support » manque (c’est la messagerie du snack vers Winorder).
  // Aucun lien vers la console depuis l’espace d’un snack.
  const small = 'flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm font-semibold text-ink/70 transition hover:bg-ink/[0.05] hover:text-ink';

  const links = (
    <>
      <Link href={`/service/${slug}`} className="mb-4 flex shrink-0 items-center justify-center gap-2 rounded-btn bg-accent px-4 py-3 text-[15px] font-extrabold text-accent-fg transition hover:opacity-90">
        <MonitorSmartphone className="size-5" aria-hidden />
        Lancer le service
      </Link>
      <nav className="flex-1 space-y-1" aria-label="Administration">
        {sections.map((section) => {
          const active = isSectionActive(pathname, section);
          return (
            <Link
              key={section.key}
              href={section.href}
              onClick={() => setOpen(false)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-[10px] px-3 py-3 text-[16px] font-bold transition',
                active ? 'bg-accent-soft text-accent' : 'text-ink/80 hover:bg-ink/[0.05] hover:text-ink',
              )}
            >
              <section.icon className="size-5 shrink-0" aria-hidden />
              {section.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-6 space-y-0.5 border-t border-line pt-3">
        <a href={`/fr/${slug}`} target="_blank" rel="noopener noreferrer" className={small}>
          <ExternalLink className="size-4" aria-hidden />
          Voir le site
        </a>
        {!operator && (
          <Link href={`/support/${slug}`} onClick={() => setOpen(false)} className={small}>
            <LifeBuoy className="size-4" aria-hidden />
            <span className="flex-1">Aide et support</span>
            {supportUnread > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-danger px-1.5 text-[11px] font-extrabold leading-5 text-white">{supportUnread}</span>}
          </Link>
        )}
        {multi && !operator && (
          <Link href={`/admin?espace=${slug}`} className={small}>
            <ArrowLeftRight className="size-4" aria-hidden />
            Changer de restaurant
          </Link>
        )}
        <Link href={`/account?espace=${operator ? 'winorder' : slug}`} className={small}>
          <UserCircle className="size-4" aria-hidden />
          Mon compte
        </Link>
        <form action={signOut}>
          <button type="submit" className={cn(small, 'w-full text-left')}>
            <LogOut className="size-4" aria-hidden />
            Se déconnecter
          </button>
        </form>
        <p className="truncate px-3 pt-2 text-xs text-muted">{email}</p>
      </div>
    </>
  );

  const adminHome = `/admin/${slug}`;
  const identity = (
    <Link
      href={adminHome}
      onClick={(e) => {
        setOpen(false);
        scrollTopIfHere(e, pathname, adminHome);
      }}
      className="flex min-w-0 items-center gap-3 rounded-[12px] transition hover:opacity-80"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-ink text-bg">
        <Store className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted">{role === 'operator' ? 'Réglage par Winorder' : 'Espace gérant'}</p>
        <p className="truncate text-[15px] font-extrabold leading-tight">{name}</p>
        <Badge tone={status === 'live' ? 'ok' : 'warn'} className="mt-1">
          {status === 'live' ? 'En ligne' : status === 'draft' ? 'Brouillon' : 'Hors ligne'}
        </Badge>
      </div>
    </Link>
  );

  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-y-auto border-r border-line bg-surface p-4 lg:flex print:!hidden">
        <div className="mb-6 px-1 pt-1">{identity}</div>
        {links}
      </aside>

      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-surface/95 px-4 py-3 backdrop-blur lg:hidden print:!hidden">
        {identity}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Ouvrir le menu"
          className="grid size-11 place-items-center rounded-full border border-line"
        >
          <Menu className="size-5" aria-hidden />
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="anim-fade absolute inset-0 bg-black/50" onClick={() => setOpen(false)} aria-hidden />
          <div className="anim-sheet absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-surface p-4">
            <div className="mb-5 flex items-start justify-between gap-2">
              {identity}
              <button type="button" onClick={() => setOpen(false)} aria-label="Fermer" className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-ink/[0.06]">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {links}
          </div>
        </div>
      )}
    </>
  );
}
