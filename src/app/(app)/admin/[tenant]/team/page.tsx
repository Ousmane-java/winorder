import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireAccess } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { TeamEditor, type Member } from '@/components/admin/team-editor';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Mon équipe' };

export default function TeamPage(props: PageProps<'/admin/[tenant]/team'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Team params={props.params} />
    </Suspense>
  );
}

async function Team({ params }: Pick<PageProps<'/admin/[tenant]/team'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireAccess(slug, 'manager');
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from('tenant_members').select('user_id, role').eq('tenant_id', access.tenant.id);
  const members: Member[] = await Promise.all(
    (data ?? []).map(async (m) => {
      const { data: u } = await admin.auth.admin.getUserById(m.user_id);
      return { userId: m.user_id, email: u.user?.email ?? 'compte inconnu', role: m.role as Member['role'] };
    }),
  );
  return (
    <>
      <PageHeader title="Mon équipe" description="Les personnes qui ont accès à ton snack. Ajoute un employé, dépanne-le s’il oublie son mot de passe, retire un accès." />
      <TeamEditor slug={slug} members={members} viewerRole={access.role} selfId={access.userId} />
    </>
  );
}
