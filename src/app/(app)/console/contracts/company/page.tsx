import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { requireOperator } from '@/lib/auth';
import { getCompany } from '@/lib/contracts/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { CompanyForm } from '@/components/console/contract-form';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Mes informations' };

export default function CompanyPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Company />
    </Suspense>
  );
}

async function Company() {
  await connection();
  await requireOperator();
  return (
    <>
      <PageHeader title="Mes informations" description="Remplies une fois, reprises dans chaque nouveau contrat. Les contrats déjà créés ne changent pas." />
      <CompanyForm initial={await getCompany(createSupabaseAdminClient())} />
    </>
  );
}
