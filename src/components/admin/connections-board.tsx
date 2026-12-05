'use client';

import Link from 'next/link';
import { ArrowRight, Check, CircleAlert, Circle, CreditCard, Globe, Mail, Rocket } from 'lucide-react';
import type { ConnectionKey, ConnectionRow } from '@/lib/domains/connections';
import { cn } from '@/lib/utils';
import { DomainsPanel, type DomainView } from './connections-domains';

const ICONS: Record<ConnectionKey, typeof CreditCard> = { payments: CreditCard, domain: Globe, email: Mail, golive: Rocket };

const STATE = {
  ok: { label: 'Prêt', icon: Check, ring: 'bg-ok text-white', chip: 'bg-ok-soft text-ok' },
  warn: { label: 'Action attendue', icon: CircleAlert, ring: 'bg-warn text-white', chip: 'bg-warn-soft text-warn' },
  todo: { label: 'À faire', icon: Circle, ring: 'bg-ink/15 text-ink/60', chip: 'bg-ink/[0.07] text-muted' },
} as const;

/** Les quatre lignes du Centre de connexion : Paiement · Domaine · E-mails · Mise en ligne. */
export function ConnectionsBoard({ slug, rows, domains, publicUrl, rootConfigured }: { slug: string; rows: ConnectionRow[]; domains: DomainView[]; publicUrl: string; rootConfigured: boolean }) {
  const ready = rows.filter((r) => r.state === 'ok').length;
  return (
    <div className="space-y-4">
      <p className="text-sm font-semibold text-muted" aria-live="polite">
        {ready} étape{ready > 1 ? 's' : ''} sur {rows.length} prête{ready > 1 ? 's' : ''}
      </p>
      <ol className="space-y-4">
        {rows.map((row) => {
          const Icon = ICONS[row.key];
          const s = STATE[row.state];
          const StateIcon = s.icon;
          return (
            <li key={row.key} className="rounded-card border border-line bg-surface p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]" aria-label={row.title}>
              <div className="flex items-start gap-4">
                <span className={cn('mt-0.5 grid size-9 shrink-0 place-items-center rounded-full', s.ring)} aria-hidden>
                  <StateIcon className="size-5" strokeWidth={row.state === 'ok' ? 3 : 2} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="flex items-center gap-2 text-lg font-extrabold">
                      <Icon className="size-5 text-muted" aria-hidden />
                      {row.title}
                    </h2>
                    <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-bold', s.chip)}>{s.label}</span>
                  </div>
                  <p className="mt-1.5 text-[15px]">{row.summary}</p>
                  {row.next && (
                    <p className="mt-1.5 flex items-start gap-1.5 text-sm text-muted">
                      <ArrowRight className="mt-0.5 size-4 shrink-0" aria-hidden />
                      <span>{row.next}</span>
                    </p>
                  )}
                  {row.checks && row.checks.length > 0 && (
                    <ul className="mt-3 space-y-1 text-sm">
                      {row.checks.map((c) => (
                        <li key={c.label} className="flex items-start gap-2">
                          {c.ok ? <Check className="mt-0.5 size-4 shrink-0 text-ok" strokeWidth={3} aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />}
                          <span className={c.ok ? 'text-muted' : ''}>{c.label}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {row.link && (
                    <Link href={row.link.href} className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-sm font-bold transition hover:border-accent hover:text-accent">
                      {row.link.label}
                      <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  )}
                  {row.key === 'domain' && <DomainsPanel slug={slug} publicUrl={publicUrl} domains={domains} rootConfigured={rootConfigured} />}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
