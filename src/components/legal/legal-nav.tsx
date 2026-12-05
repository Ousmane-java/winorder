import Link from 'next/link';
import type { Locale } from '@/i18n/config';
import { LEGAL_LABELS } from '@/lib/legal/texts';
import { cn } from '@/lib/utils';

/** Liens entre les quatre pages légales d'un snack. */
export function LegalNav({ slug, locale, current }: { slug: string; locale: Locale; current: 'mentions-legales' | 'cgv' | 'confidentialite' | 'allergenes' }) {
  const l = LEGAL_LABELS[locale];
  const pages = [
    ['mentions-legales', l.notice],
    ['cgv', l.terms],
    ['confidentialite', l.privacy],
    ['allergenes', l.allergens],
  ] as const;
  return (
    <nav aria-label={l.notice} className="mt-10 flex flex-wrap gap-2 border-t border-line pt-6">
      {pages.map(([page, label]) => (
        <Link
          key={page}
          href={`/${locale}/${slug}/${page}`}
          aria-current={page === current ? 'page' : undefined}
          className={cn('rounded-full border px-3.5 py-1.5 text-sm font-bold transition', page === current ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:border-ink/30')}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
