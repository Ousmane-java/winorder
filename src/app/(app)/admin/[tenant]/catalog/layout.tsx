import { Suspense, type ReactNode } from 'react';
import { CatalogTabs } from '@/components/admin/catalog-tabs';
import { PageHeader } from '@/components/admin/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export default function CatalogLayout({ children, params }: { children: ReactNode; params: Promise<{ tenant: string }> }) {
  return (
    <>
      <PageHeader title="Produits et choix" description="Tes produits, leurs prix et les choix proposés au client." />
      <Suspense fallback={<div className="mb-6 h-[49px] border-b border-line" aria-hidden />}>
        <CatalogTabs params={params} />
      </Suspense>
      {children}
    </>
  );
}
