import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireAccess } from '@/lib/auth';
import { loadAdminCatalog } from '@/lib/data/admin-catalog';
import { PageSkeleton } from '@/components/admin/ui';
import { GroupsEditor } from '@/components/admin/groups-editor';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Groupes d’options' };

export default function GroupsPage(props: PageProps<'/admin/[tenant]/catalog/groups'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Groups params={props.params} />
    </Suspense>
  );
}

async function Groups({ params }: Pick<PageProps<'/admin/[tenant]/catalog/groups'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireAccess(slug, 'manager');
  const catalog = await loadAdminCatalog(access.tenant.id);
  return <GroupsEditor slug={slug} role={access.role === 'operator' ? 'operator' : 'manager'} groups={catalog.groups} />;
}
