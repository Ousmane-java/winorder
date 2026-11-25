'use client';

import { use } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

export function CatalogTabs({ params }: { params: Promise<{ tenant: string }> }) {
  const { tenant } = use(params);
  const pathname = usePathname();
  const base = `/admin/${tenant}/catalog`;
  const tabs = [
    { href: base, label: 'Produits', match: (p: string) => p === base || p.startsWith(`${base}/products`) },
    { href: `${base}/categories`, label: 'Catégories', match: (p: string) => p.startsWith(`${base}/categories`) },
    { href: `${base}/groups`, label: 'Groupes d’options', match: (p: string) => p.startsWith(`${base}/groups`) },
    { href: `${base}/rules`, label: 'Règles de choix', match: (p: string) => p.startsWith(`${base}/rules`) },
  ];
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-line" aria-label="Catalogue">
      {tabs.map((t) => {
        const active = t.match(pathname);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-4 py-3 text-[15px] font-bold transition',
              active ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink',
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
