'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { adminSections, isSectionActive, isTabActive } from './sections';

/** Les onglets de la rubrique ouverte, au-dessus de la page. */
export function SectionTabs({ slug, operator }: { slug: string; operator: boolean }) {
  const pathname = usePathname();
  const section = adminSections(slug, operator).find((s) => isSectionActive(pathname, s));
  if (!section || section.tabs.length === 0) return null;
  return (
    <nav className="mb-6 overflow-x-auto print:hidden" aria-label={section.label}>
      <div className="inline-flex gap-1 rounded-full border border-line bg-surface p-1">
        {section.tabs.map((tab) => {
          const active = isTabActive(pathname, tab);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={cn('shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold transition', active ? 'bg-ink text-bg' : 'text-muted hover:text-ink')}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
