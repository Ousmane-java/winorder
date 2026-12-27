import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Building2, Plus } from 'lucide-react';
import { requireOperator } from '@/lib/auth';
import { listContracts } from '@/lib/contracts/service';
import { CONTRACT_STATUS, type ContractStatus } from '@/lib/contracts/types';
import { longDate, money } from '@/lib/contracts/template';
import { feeLabel } from '@/lib/payments/fee';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { Badge } from '@/components/ui/field';
import { ButtonLink } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Contrats' };

export default function ContractsPage(props: PageProps<'/console/contracts'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Contracts searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Contracts({ searchParams }: Pick<PageProps<'/console/contracts'>, 'searchParams'>) {
  await connection();
  await requireOperator();
  const wanted = (await searchParams).statut;
  const all = await listContracts(createSupabaseAdminClient());
  const filter = typeof wanted === 'string' && wanted in CONTRACT_STATUS ? (wanted as ContractStatus) : null;
  const rows = filter ? all.filter((c) => c.status === filter) : all;
  const filters: [ContractStatus | null, string][] = [[null, 'Tous'], ...(Object.keys(CONTRACT_STATUS) as ContractStatus[]).map((s) => [s, CONTRACT_STATUS[s][0]] as [ContractStatus, string])];

  return (
    <>
      <PageHeader
        title="Contrats"
        description="Génère le contrat, envoie-le au snack, puis range ici la version signée."
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/console/contracts/company" variant="secondary">
              <Building2 className="size-4" aria-hidden />
              Mes informations
            </ButtonLink>
            <ButtonLink href="/console/contracts/new">
              <Plus className="size-4" aria-hidden />
              Générer un contrat
            </ButtonLink>
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {filters.map(([value, label]) => (
          <Link
            key={label}
            href={value ? `/console/contracts?statut=${value}` : '/console/contracts'}
            className={cn('rounded-full border px-4 py-2 text-sm font-bold', filter === value ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:bg-ink/[0.04]')}
          >
            {label} <span className="opacity-70">{value ? all.filter((c) => c.status === value).length : all.length}</span>
          </Link>
        ))}
      </div>
      <Card padded={false}>
        <ul className="divide-y divide-line">
          {rows.length === 0 && <li className="p-6 text-sm text-muted">{all.length === 0 ? 'Aucun contrat. Commence par « Mes informations », puis génère le premier.' : 'Aucun contrat dans cet état.'}</li>}
          {rows.map((c) => {
            const [label, tone] = CONTRACT_STATUS[c.status];
            const t = c.data.terms;
            return (
              <li key={c.id}>
                <Link href={`/console/contracts/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 hover:bg-bg/60">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="truncate font-bold">{c.clientName}</p>
                    <p className="text-xs text-muted">
                      {c.number} · prise d’effet le {longDate(t.startDate)}
                    </p>
                  </div>
                  <p className="text-sm text-muted">
                    {money(t.monthlyCents)}/mois · {feeLabel(t.feeBps, t.feeFixedCents)}
                  </p>
                  <div className="flex items-center gap-2">
                    {c.signedFile && <Badge tone="accent">PDF signé rangé</Badge>}
                    <Badge tone={tone}>{label}</Badge>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
