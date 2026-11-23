import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { loadTickets } from '@/lib/data/platform';
import { Badge } from '@/components/ui/field';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { LiveRefresh } from '@/components/console/live';
import { ago } from '@/components/console/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Support' };

export default function SupportPage(props: PageProps<'/console/support'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Support searchParams={props.searchParams} />
    </Suspense>
  );
}

const CATEGORY: Record<string, string> = { outage: 'Panne', payment: 'Paiement', orders: 'Commandes', menu: 'Carte', other: 'Autre' };
const STATUS: Record<string, [string, 'warn' | 'accent' | 'ok']> = { open: ['Ouverte', 'warn'], in_progress: ['En cours', 'accent'], resolved: ['Résolue', 'ok'] };

async function Support({ searchParams }: Pick<PageProps<'/console/support'>, 'searchParams'>) {
  await connection();
  const sp = await searchParams;
  const filter = sp.status === 'all' ? 'all' : 'open';
  const tickets = await loadTickets({ status: filter === 'all' ? undefined : 'open' });
  return (
    <>
      <PageHeader title="Support" description="Les messages de tes snacks. Réponds ici : ils le voient en haut de leur espace." actions={<LiveRefresh seconds={20} />} />
      <div className="mb-4 flex gap-2">
        {[
          ['open', 'À traiter'],
          ['all', 'Toutes'],
        ].map(([key, label]) => (
          <Link key={key} href={key === 'open' ? '/console/support' : '/console/support?status=all'} className={'rounded-full border px-4 py-2 text-sm font-bold transition ' + (filter === key ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:border-ink/30')}>
            {label}
          </Link>
        ))}
      </div>
      <Card padded={false}>
        <ul className="divide-y divide-line">
          {tickets.length === 0 && <li className="p-6 text-sm text-muted">Aucune conversation.</li>}
          {tickets.map((k) => {
            const [label, tone] = STATUS[k.status] ?? ['?', 'warn' as const];
            return (
              <li key={k.id}>
                <Link href={'/console/support/' + k.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 hover:bg-bg/60">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      {k.operatorUnread && <span className="size-2.5 rounded-full bg-danger" aria-label="Non lu" />}
                      <span className="truncate font-bold">{k.subject}</span>
                    </span>
                    <span className="text-sm text-muted">
                      {k.tenantName} · {CATEGORY[k.category] ?? k.category} · {k.createdByEmail ?? ''}
                    </span>
                  </span>
                  {k.priority === 'urgent' && <Badge tone="danger">Urgent</Badge>}
                  <Badge tone={tone}>{label}</Badge>
                  <span className="w-24 text-right text-xs text-muted">{ago(k.updatedAt)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
