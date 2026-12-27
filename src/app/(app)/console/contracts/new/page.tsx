import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { requireOperator } from '@/lib/auth';
import { prefill } from '@/lib/contracts/service';
import { businessDate } from '@/lib/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { ContractForm } from '@/components/console/contract-form';
import { cn } from '@/lib/utils';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Générer un contrat' };

export default function NewContractPage(props: PageProps<'/console/contracts/new'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewContract searchParams={props.searchParams} />
    </Suspense>
  );
}

async function NewContract({ searchParams }: Pick<PageProps<'/console/contracts/new'>, 'searchParams'>) {
  await connection();
  await requireOperator();
  const raw = (await searchParams).snack;
  const slug = typeof raw === 'string' && /^[a-z0-9-]{2,60}$/.test(raw) ? raw : null;
  const db = createSupabaseAdminClient();
  const [{ data: tenants }, initial] = await Promise.all([
    db.from('tenants').select('slug, name').eq('is_demo', false).neq('status', 'archived').order('name'),
    prefill(db, slug, businessDate(new Date(), 'Europe/Paris')),
  ]);
  const chosen = initial.tenantId ? slug : null;

  return (
    <>
      <PageHeader title="Générer un contrat" description="Choisis le snack : ce que Winorder sait déjà est rempli." />
      <div className="mb-6 flex flex-wrap gap-2" aria-label="Snack du contrat">
        {[...(tenants ?? []), { slug: '', name: 'Autre (pas encore créé)' }].map((t) => (
          <Link
            key={t.slug || 'autre'}
            href={t.slug ? `/console/contracts/new?snack=${t.slug}` : '/console/contracts/new'}
            className={cn('rounded-full border px-4 py-2 text-sm font-bold', (chosen ?? '') === t.slug ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:bg-ink/[0.04]')}
          >
            {t.name}
          </Link>
        ))}
      </div>
      <ContractForm key={chosen ?? 'autre'} tenantId={initial.tenantId} initial={initial.data} />
    </>
  );
}
