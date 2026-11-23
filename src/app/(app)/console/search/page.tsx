import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Inbox, LifeBuoy, ReceiptText, Store, User } from 'lucide-react';
import { globalSearch, type SearchHit } from '@/lib/data/platform';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Recherche' };

export default function SearchPage(props: PageProps<'/console/search'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Results searchParams={props.searchParams} />
    </Suspense>
  );
}

const KIND: Record<SearchHit['kind'], [string, typeof Store]> = {
  snack: ['Snack', Store],
  user: ['Compte', User],
  order: ['Commande', ReceiptText],
  lead: ['Demande de démo', Inbox],
  ticket: ['Support', LifeBuoy],
};

async function Results({ searchParams }: Pick<PageProps<'/console/search'>, 'searchParams'>) {
  await connection();
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q ?? '').trim().slice(0, 60);
  const hits = await globalSearch(q);
  return (
    <>
      <PageHeader title="Recherche" description="Snacks, comptes, commandes (numéro ou prénom), demandes de démo et conversations." />
      <form method="get" className="mb-6">
        <input name="q" defaultValue={q} autoFocus placeholder="Cherche un snack, un e-mail, un numéro de commande…" aria-label="Recherche" className="h-12 w-full rounded-[12px] border border-line bg-surface px-4 text-[16px] focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15" />
      </form>
      {q.length < 2 ? (
        <p className="text-sm text-muted">Tape au moins 2 caractères.</p>
      ) : hits.length === 0 ? (
        <p className="text-sm text-muted">Aucun résultat pour « {q} ».</p>
      ) : (
        <Card padded={false}>
          <ul className="divide-y divide-line">
            {hits.map((h, i) => {
              const [label, Icon] = KIND[h.kind];
              return (
                <li key={i}>
                  <Link href={h.href} className="flex items-center gap-4 px-5 py-3.5 hover:bg-bg/60">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ink/[0.06]">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{h.title}</span>
                      <span className="block truncate text-sm text-muted">{h.sub}</span>
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wide text-muted">{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
