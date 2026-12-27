'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Banknote, FileSignature, Globe, Mail, Wallet, Bell, Inbox, LayoutDashboard, LifeBuoy, LogOut, Megaphone, Menu, ScrollText, ShieldCheck, Store, Users, X, Settings2 } from 'lucide-react';
import { signOut } from '@/app/actions/auth';
import { cn } from '@/lib/utils';

export type NavCounts = { critical: number; alerts: number; support: number; leads: number };

export function ConsoleNav({ email, counts }: { email: string; counts: NavCounts }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const items = [
    { href: '/console', label: 'Vue d’ensemble', icon: LayoutDashboard, exact: true, badge: counts.critical > 0 ? { n: counts.critical, tone: 'danger' as const } : counts.alerts > 0 ? { n: counts.alerts, tone: 'warn' as const } : null },
    { href: '/console/snacks', label: 'Snacks', icon: Store },
    { href: '/console/payments', label: 'Paiements', icon: Banknote },
    { href: '/console/domains', label: 'Domaines', icon: Globe },
    { href: '/console/contracts', label: 'Contrats', icon: FileSignature },
    { href: '/console/billing', label: 'Facturation', icon: Wallet },
    { href: '/console/support', label: 'Support', icon: LifeBuoy, badge: counts.support > 0 ? { n: counts.support, tone: 'danger' as const } : null },
    { href: '/console/demandes', label: 'Demandes de démo', icon: Inbox, badge: counts.leads > 0 ? { n: counts.leads, tone: 'warn' as const } : null },
    { href: '/console/announcements', label: 'Annonces', icon: Megaphone },
    { href: '/console/users', label: 'Utilisateurs', icon: Users },
    { href: '/console/security', label: 'Sécurité des comptes', icon: ShieldCheck },
    { href: '/console/journal', label: 'Journal d’activité', icon: ScrollText },
    { href: '/console/emails', label: 'E-mails envoyés', icon: Mail },
    { href: '/console/system', label: 'Système', icon: Settings2 },
  ];
  const active = (i: { href: string; exact?: boolean }) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(`${i.href}/`));

  const body = (
    <>
      <nav className="flex-1 space-y-1" aria-label="Console">
        {items.map((item) => {
          const on = active(item);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              aria-current={on ? 'page' : undefined}
              className={cn('flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[15px] font-semibold transition', on ? 'bg-accent-soft text-accent' : 'text-ink/75 hover:bg-ink/[0.05] hover:text-ink')}
            >
              <item.icon className="size-5 shrink-0" aria-hidden />
              <span className="flex-1">{item.label}</span>
              {item.badge && (
                <span className={cn('grid min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-extrabold leading-5 text-white', item.badge.tone === 'danger' ? 'bg-danger' : 'bg-warn')}>{item.badge.n}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="mt-6 space-y-1 border-t border-line pt-4">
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

  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface px-4 py-3 lg:hidden print:hidden">
        <p className="flex items-center gap-2 font-extrabold">
          <Bell className="size-5 text-accent" aria-hidden />
          Console Winorder
        </p>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="Menu" className="grid size-10 place-items-center rounded-full hover:bg-ink/[0.06]">
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </button>
      </div>
      {open && <div className="anim-fade fixed inset-x-0 bottom-0 top-[57px] z-20 flex flex-col overflow-y-auto bg-surface p-4 lg:hidden">{body}</div>}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-surface p-4 lg:flex print:hidden">
        <div className="mb-6 px-2 pt-1">
          <p className="flex items-center gap-2 text-lg font-extrabold">
            <Bell className="size-5 text-accent" aria-hidden />
            Console Winorder
          </p>
          <p className="mt-0.5 text-xs font-semibold text-muted">Opérateur · toute la plateforme</p>
        </div>
        {body}
      </aside>
    </>
  );
}
