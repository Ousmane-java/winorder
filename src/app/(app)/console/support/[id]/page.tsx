import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { markTicketReadByOperator } from '@/app/actions/console';
import { loadTicket } from '@/lib/data/platform';
import { Badge } from '@/components/ui/field';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { TicketReply } from '@/components/console/support-ui';
import { ago } from '@/components/console/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Conversation' };

export default function TicketPage(props: PageProps<'/console/support/[id]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Ticket params={props.params} />
    </Suspense>
  );
}

const CATEGORY: Record<string, string> = { outage: 'Panne', payment: 'Paiement', orders: 'Commandes', menu: 'Carte', other: 'Autre' };

async function Ticket({ params }: Pick<PageProps<'/console/support/[id]'>, 'params'>) {
  await connection();
  const { id } = await params;
  const data = await loadTicket(id);
  if (!data) notFound();
  const { ticket, messages } = data;
  // ouvrir la conversation = la marquer lue (le message du snack n'est plus « non lu »)
  if (ticket.operatorUnread) await markTicketReadByOperator(id);

  return (
    <>
      <Link href="/console/support" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        Support
      </Link>
      <PageHeader title={ticket.subject} description={ticket.tenantName + ' · ' + (CATEGORY[ticket.category] ?? ticket.category) + ' · ouverte ' + ago(ticket.createdAt)} actions={ticket.priority === 'urgent' ? <Badge tone="danger">Urgent</Badge> : undefined} />
      <p className="mb-4 text-sm">
        <Link href={'/console/restaurants/' + ticket.tenantSlug} className="font-bold text-accent hover:underline">
          Voir la fiche de {ticket.tenantName}
        </Link>
        {ticket.createdByEmail && <span className="text-muted"> · écrit par {ticket.createdByEmail}</span>}
      </p>
      <ol className="mb-6 space-y-3">
        {messages.map((m) => (
          <li key={m.id} className={'max-w-2xl rounded-card border p-4 ' + (m.role === 'operator' ? 'ml-auto border-accent/30 bg-accent-soft' : 'border-line bg-surface')}>
            <p className="mb-1 text-xs font-bold text-muted">
              {m.role === 'operator' ? 'Vous (Winorder)' : m.author ?? 'Le restaurant'} · {ago(m.at)}
            </p>
            <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{m.body}</p>
          </li>
        ))}
      </ol>
      <TicketReply id={ticket.id} status={ticket.status as 'open' | 'in_progress' | 'resolved'} />
    </>
  );
}
