import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireAccess } from '@/lib/auth';
import { loadAdminCatalog } from '@/lib/data/admin-catalog';
import { PageSkeleton } from '@/components/admin/ui';
import { ProductEditor } from '@/components/admin/product-editor';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Produit' };

export default function ProductPage(props: PageProps<'/admin/[tenant]/catalog/products/[id]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Editor params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Editor({ params, searchParams }: Pick<PageProps<'/admin/[tenant]/catalog/products/[id]'>, 'params' | 'searchParams'>) {
  const { tenant: slug, id } = await params;
  const { category } = await searchParams;
  const access = await requireAccess(slug, 'manager');
  const catalog = await loadAdminCatalog(access.tenant.id);
  const isNew = id === 'new';
  const product = isNew ? null : catalog.products.find((p) => p.id === id) ?? null;
  if (!isNew && !product) notFound();
  return (
    <ProductEditor
      key={id}
      slug={slug}
      role={access.role === 'operator' ? 'operator' : 'manager'}
      categories={catalog.categories}
      groups={catalog.groups}
      product={product}
      links={product ? catalog.links[product.id] ?? [] : []}
      defaultCategoryId={typeof category === 'string' ? category : undefined}
    />
  );
}
