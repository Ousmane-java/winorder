import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireAccess } from '@/lib/auth';
import { loadAdminCatalog } from '@/lib/data/admin-catalog';
import { PageSkeleton } from '@/components/admin/ui';
import { ProductList } from '@/components/admin/product-list';
import { PhotoProgress } from '@/components/admin/photo-progress';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Produits et choix' };

export default function CatalogPage(props: PageProps<'/admin/[tenant]/catalog'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Products params={props.params} />
    </Suspense>
  );
}

async function Products({ params }: Pick<PageProps<'/admin/[tenant]/catalog'>, 'params'>) {
  const { tenant: slug } = await params;
  const { tenant } = await requireAccess(slug, 'manager');
  const catalog = await loadAdminCatalog(tenant.id);
  return (
    <>
      <PhotoProgress slug={slug} catalog={catalog} />
      <ProductList slug={slug} categories={catalog.categories} products={catalog.products} />
    </>
  );
}
