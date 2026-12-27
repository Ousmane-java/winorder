import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { requireOperator } from '@/lib/auth';
import { getContract } from '@/lib/contracts/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { ContractForm } from '@/components/console/contract-form';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Modifier le contrat' };

export default function EditContractPage(props: PageProps<'/console/contracts/[id]/edit'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Edit params={props.params} />
    </Suspense>
  );
}

async function Edit({ params }: Pick<PageProps<'/console/contracts/[id]/edit'>, 'params'>) {
  await connection();
  await requireOperator();
  const contract = await getContract(createSupabaseAdminClient(), (await params).id);
  if (!contract) notFound();
  if (contract.status !== 'draft') redirect(`/console/contracts/${contract.id}`);
  return (
    <>
      <PageHeader title={`Modifier ${contract.number}`} description="Un contrat reste modifiable tant qu’il est en brouillon." />
      <ContractForm id={contract.id} tenantId={contract.tenantId} initial={contract.data} />
    </>
  );
}
