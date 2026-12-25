'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3, ExternalLink, LayoutDashboard, LogOut, Menu, MonitorSmartphone, Palette, ReceiptText,
  Settings, Store, Users, UtensilsCrossed, X, ArrowLeftRight, LifeBuoy, UserCircle, QrCode, Megaphone, Tag, Scale, ClipboardList, Rocket, Plug,
} from 'lucide-react';
import { signOut } from '@/app/actions/auth';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/field';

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
  const base = `/admin/${slug}`;

  // L'opérateur n'a que la configuration du snack (mise en place). Aucun lien vers la console depuis l'espace d'un snack.
  // Le gérant a tout ce qu'il faut pour exploiter SON snack, de façon autonome (y compris relier son paiement, son domaine et ses e-mails : « Connexions »).
  type Item = { href: string; label: string; icon: typeof Store; exact?: boolean; badge?: number };
  const sections: { title: string | null; items: Item[] }[] =
    role === 'operator'
      ? [
          {
            title: null,
            items: [
              { href: `${base}/catalog`, label: 'Carte et règles', icon: UtensilsCrossed },
              { href: `${base}/site`, label: 'Site & apparence', icon: Palette },
              { href: `${base}/settings`, label: 'Réglages et paiements', icon: Settings },
              { href: `${base}/legal`, label: 'Infos légales', icon: Scale },
              { href: `${base}/team`, label: 'Équipe et comptes', icon: Users },
              { href: `${base}/connections`, label: 'Connexions', icon: Plug },
              { href: `${base}/mise-en-ligne`, label: 'Mise en ligne', icon: Rocket },
            ],
          },
        ]
      : [
          {
            title: 'Au quotidien',
            items: [
              { href: base, label: 'Vue d’ensemble', icon: LayoutDashboard, exact: true },
              { href: `${base}/orders`, label: 'Commandes', icon: ReceiptText },
              { href: `${base}/service-report`, label: 'Bilan du service', icon: ClipboardList },
              { href: `${base}/reports`, label: 'Tendances', icon: BarChart3 },
            ],
          },
          {
            title: 'Ma carte',
            items: [
              { href: `${base}/catalog`, label: 'Produits et choix', icon: UtensilsCrossed },
              { href: `${base}/promos`, label: 'Codes promo', icon: Tag },
            ],
          },
          {
            title: 'Mon site',
            items: [
              { href: `${base}/site`, label: 'Apparence et textes', icon: Palette },
              { href: `${base}/announcements`, label: 'Annonces', icon: Megaphone },
              { href: `${base}/share`, label: 'Partager (QR code)', icon: QrCode },
            ],
          },
          {
            title: 'Réglages',
            items: [
              { href: `${base}/settings`, label: 'Horaires et commandes', icon: Settings },
              { href: `${base}/team`, label: 'Mon équipe', icon: Users },
              { href: `${base}/connections`, label: 'Connexions', icon: Plug },
              { href: `${base}/legal`, label: 'Infos légales', icon: Scale },
              ...(status !== 'live' ? [{ href: `${base}/mise-en-ligne`, label: 'Mise en ligne', icon: Rocket }] : []),
              { href: `/support/${slug}`, label: 'Aide et support', icon: LifeBuoy, badge: supportUnread },
            ],
          },
        ];

  const isActive = (item: { href: string; exact?: boolean }) =>
    item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);

  const links = (
    <>
      <nav className="flex-1 space-y-4" aria-label="Administration">
        {sections.map((section) => (
          <div key={section.title ?? 'config'} className="space-y-0.5">
            {section.title && <p className="px-3 pb-1 text-[11px] font-extrabold uppercase tracking-wider text-muted">{section.title}</p>}
            {section.items.map((item) => {
              const active = isActive(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-3 rounded-[10px] px-3 py-2 text-[15px] font-semibold transition',
                    active ? 'bg-accent-soft text-accent' : 'text-ink/75 hover:bg-ink/[0.05] hover:text-ink',
                  )}
                >
                  <item.icon className="size-5 shrink-0" aria-hidden />
                  <span className="flex-1">{item.label}</span>
                  {(item.badge ?? 0) > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-danger px-1.5 text-[11px] font-extrabold leading-5 text-white">{item.badge}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="mt-6 space-y-1 border-t border-line pt-4">
        {role !== 'operator' && (
          <Link href={`/service/${slug}`} className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[15px] font-semibold text-ink/75 transition hover:bg-ink/[0.05] hover:text-ink">
            <MonitorSmartphone className="size-5" aria-hidden />
            Écran de service
          </Link>
        )}
        <a href={`/fr/${slug}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[15px] font-semibold text-ink/75 transition hover:bg-ink/[0.05] hover:text-ink">
          <ExternalLink className="size-5" aria-hidden />
          Voir le site
        </a>
        {multi && role !== 'operator' && (
          <Link href="/admin" className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[15px] font-semibold text-ink/75 transition hover:bg-ink/[0.05] hover:text-ink">
            <ArrowLeftRight className="size-5" aria-hidden />
            Changer de snack
          </Link>
        )}
        <Link href="/account" className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[15px] font-semibold text-ink/75 transition hover:bg-ink/[0.05] hover:text-ink">
          <UserCircle className="size-5" aria-hidden />
          Mon compte
        </Link>
        <form action={signOut}>
          <button type="submit" className="flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left text-[15px] font-semibold text-ink/75 transition hover:bg-ink/[0.05] hover:text-ink">
            <LogOut className="size-5" aria-hidden />
            Se déconnecter
          </button>
        </form>
        <p className="truncate px-3 pt-2 text-xs text-muted">{email}</p>
      </div>
    </>
  );

  const identity = (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-ink text-bg">
        <Store className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[15px] font-extrabold leading-tight">{name}</p>
        <Badge tone={status === 'live' ? 'ok' : 'warn'} className="mt-1">
          {status === 'live' ? 'En ligne' : status === 'draft' ? 'Brouillon' : 'Hors ligne'}
        </Badge>
      </div>
    </div>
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
