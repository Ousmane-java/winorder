import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireAccess } from '@/lib/auth';
import { getLegalForAdmin } from '@/lib/legal/data';
import { legalChecks } from '@/lib/legal/golive-checks';
import { retentionDays } from '@/lib/legal/platform';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { LegalEditor } from '@/components/admin/legal-editor';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Infos légales' };

export default function LegalPage(props: PageProps<'/admin/[tenant]/legal'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Legal params={props.params} />
    </Suspense>
  );
}

async function Legal({ params }: Pick<PageProps<'/admin/[tenant]/legal'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireAccess(slug, 'manager');
  const [legal, checks, { count: undeclared }] = await Promise.all([
    getLegalForAdmin(access.tenant.id),
    legalChecks(access.tenant.id),
    createSupabaseAdminClient().from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', access.tenant.id).eq('allergens_declared', false),
  ]);
  return (
    <>
      <PageHeader
        title="Infos légales"
        description="Ton identité de commerçant, ton médiateur et tes conditions de vente. Elles alimentent les pages « Mentions légales », « CGV », « Confidentialité » et « Allergènes » de ton site."
      />
      <LegalEditor slug={slug} legal={legal} checks={checks.map(({ id, label, level, ok, hint, href }) => ({ id, label, level, ok, hint, href }))} retentionDays={retentionDays()} undeclared={undeclared ?? 0} />
    </>
  );
}
