import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { Locale } from '@/i18n/config';
import { LEGAL_LABELS, type LegalDoc, type LegalBlock } from '@/lib/legal/texts';
import { LegalNav } from './legal-nav';

function Block({ block }: { block: LegalBlock }) {
  if (block.kind === 'p') return <p className="mt-3 text-[15px] leading-relaxed">{block.text}</p>;
  if (block.kind === 'list')
    return (
      <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed marker:text-accent">
        {block.items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    );
  if (block.rows.length === 0) return null;
  return (
    <dl className="mt-3 divide-y divide-line rounded-card border border-line bg-surface text-[15px]">
      {block.rows.map((r, i) => (
        <div key={i} className="grid gap-1 px-4 py-3 sm:grid-cols-[13rem_1fr] sm:gap-4">
          <dt className="font-semibold text-muted">{r.label}</dt>
          <dd className="min-w-0 break-words font-medium">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Page légale d'un snack (mentions, CGV, confidentialité) : texte pur, rendu côté serveur, sans script.
 * Tout le contenu est affiché comme du texte (React échappe tout) : une saisie ne peut jamais devenir du HTML.
 */
export function LegalDocument({
  doc,
  locale,
  homeHref,
  slug,
  showTemplateNotice,
  current,
}: {
  doc: LegalDoc;
  locale: Locale;
  homeHref: string;
  slug: string;
  showTemplateNotice: boolean;
  current: 'mentions-legales' | 'cgv' | 'confidentialite' | 'allergenes';
}) {
  const labels = LEGAL_LABELS[locale];
  return (
    <article className="mx-auto max-w-3xl px-4 py-10 md:px-6 md:py-16">
      <Link href={homeHref} className="mb-6 inline-flex items-center gap-2 text-sm font-bold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        {labels.backHome}
      </Link>
      <h1 className="heading text-4xl md:text-5xl">{doc.title}</h1>

      {doc.incomplete.length > 0 && (
        <p role="note" className="mt-5 rounded-card border border-line bg-surface px-4 py-3 text-sm text-muted">
          {labels.incomplete} {doc.incomplete.join(', ')}.
        </p>
      )}

      <div className="mt-2">
        {doc.sections.map((s) => (
          <section key={s.id} id={s.id} className="mt-9 scroll-mt-20">
            <h2 className="heading text-2xl">{s.title}</h2>
            {s.blocks.map((b, i) => (
              <Block key={i} block={b} />
            ))}
          </section>
        ))}
      </div>

      {showTemplateNotice && <p className="mt-12 border-t border-line pt-4 text-xs text-muted">{labels.template}</p>}
      <LegalNav slug={slug} locale={locale} current={current} />
    </article>
  );
}
