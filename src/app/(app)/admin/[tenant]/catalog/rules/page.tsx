import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireAccess } from '@/lib/auth';
import { loadAdminCatalog } from '@/lib/data/admin-catalog';
import { PageSkeleton } from '@/components/admin/ui';
import { RulesBoard } from '@/components/admin/rules-board';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Règles de la carte' };

export default function RulesPage(props: PageProps<'/admin/[tenant]/catalog/rules'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Rules params={props.params} />
    </Suspense>
  );
}

async function Rules({ params }: Pick<PageProps<'/admin/[tenant]/catalog/rules'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireAccess(slug, 'manager');
  const catalog = await loadAdminCatalog(access.tenant.id);
  return <RulesBoard slug={slug} categories={catalog.categories} products={catalog.products} groups={catalog.groups} links={catalog.links} />;
}
