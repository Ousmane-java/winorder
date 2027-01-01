import Link from 'next/link';
import { CheckCircle2, CircleAlert, TriangleAlert } from 'lucide-react';
import { GROUP_LABEL, type GoLiveResult } from '@/lib/golive/types';
import { cn } from '@/lib/utils';

/**
 * Contrôle avant mise en ligne : ce qui bloque, ce qui est à améliorer, ce qui est validé.
 * Composant d'affichage pur (aucun accès base) : il sert dans la console ET dans l'admin du snack.
 * Les liens de correction (`href`) viennent du registre `src/lib/golive`.
 */
export function GoLivePanel({ results, showPassed = true, live = false, className }: { results: GoLiveResult[]; showPassed?: boolean; live?: boolean; className?: string }) {
  const blockers = results.filter((r) => r.level === 'blocking' && !r.ok);
  const warnings = results.filter((r) => r.level === 'warning' && !r.ok);
  const passed = results.filter((r) => r.ok);

  if (results.length === 0) return <p className="text-sm text-muted">Aucun contrôle disponible.</p>;

  return (
    <div className={cn('space-y-5', className)}>
      <p
        role="status"
        className={cn(
          'rounded-card border px-4 py-3 text-[15px] font-semibold',
          blockers.length === 0 ? 'border-ok/30 bg-ok-soft text-ok' : 'border-danger/30 bg-danger-soft text-danger',
        )}
      >
        {blockers.length === 0
          ? warnings.length === 0
            ? 'Tout est prêt : ce restaurant peut être mis en ligne.'
            : `${live ? '' : 'Prêt à être mis en ligne. '}${warnings.length} point${warnings.length > 1 ? 's' : ''} à améliorer.`
          : `${blockers.length} point${blockers.length > 1 ? 's' : ''} bloquant${blockers.length > 1 ? 's' : ''} à régler${live ? '' : ' avant la mise en ligne'}.`}
      </p>

      <Section title="Bloquant" tone="danger" items={blockers} />
      <Section title="À améliorer" tone="warn" items={warnings} />
      {showPassed && passed.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-sm font-bold text-muted hover:text-ink">
            {passed.length} point{passed.length > 1 ? 's' : ''} validé{passed.length > 1 ? 's' : ''}
          </summary>
          <ul className="mt-3 space-y-2.5">
            {passed.map((r) => (
              <Row key={r.key} item={r} tone="ok" />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Section({ title, tone, items }: { title: string; tone: 'danger' | 'warn'; items: GoLiveResult[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-label={title}>
      <h3 className={cn('mb-2.5 text-xs font-bold uppercase tracking-wide', tone === 'danger' ? 'text-danger' : 'text-warn')}>{title}</h3>
      <ul className="space-y-2.5">
        {items.map((r) => (
          <Row key={r.key} item={r} tone={tone} />
        ))}
      </ul>
    </section>
  );
}

function Row({ item, tone }: { item: GoLiveResult; tone: 'ok' | 'danger' | 'warn' }) {
  const Icon = tone === 'ok' ? CheckCircle2 : tone === 'danger' ? CircleAlert : TriangleAlert;
  return (
    <li className="flex items-start gap-3 text-[14.5px]">
      <Icon className={cn('mt-0.5 size-5 shrink-0', tone === 'ok' ? 'text-ok' : tone === 'danger' ? 'text-danger' : 'text-warn')} aria-hidden />
      <span className="min-w-0">
        <strong>{item.label}</strong> <span className="text-xs font-semibold uppercase tracking-wide text-muted">{GROUP_LABEL[item.group]}</span>
        <span className="block text-muted">{item.detail}</span>
        {item.href && !(tone === 'ok') && (
          <Link href={item.href} className="mt-0.5 inline-block font-bold text-accent underline-offset-4 hover:underline">
            Corriger
          </Link>
        )}
      </span>
    </li>
  );
}
