import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireAccess } from '@/lib/auth';
import { loadAdminCatalog } from '@/lib/data/admin-catalog';
import { PageSkeleton } from '@/components/admin/ui';
import { CategoriesEditor } from '@/components/admin/categories-editor';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Catégories' };

export default function CategoriesPage(props: PageProps<'/admin/[tenant]/catalog/categories'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Categories params={props.params} />
    </Suspense>
  );
}

async function Categories({ params }: Pick<PageProps<'/admin/[tenant]/catalog/categories'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireAccess(slug, 'manager');
  const catalog = await loadAdminCatalog(access.tenant.id);
  return <CategoriesEditor slug={slug} role={access.role === 'operator' ? 'operator' : 'manager'} categories={catalog.categories} />;
}
