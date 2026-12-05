import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAccess } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { runGoLiveChecks } from '@/lib/golive';
import { STATE_INFO, type TenantState } from '@/lib/onboarding/states';
import { Badge } from '@/components/ui/field';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { GoLivePanel } from '@/components/golive/golive-panel';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Mise en ligne' };

export default function GoLivePage(props: PageProps<'/admin/[tenant]/mise-en-ligne'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <GoLive params={props.params} />
    </Suspense>
  );
}

async function GoLive({ params }: Pick<PageProps<'/admin/[tenant]/mise-en-ligne'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireAccess(slug, 'manager');
  const results = await runGoLiveChecks(createSupabaseAdminClient(), access.tenant.id);
  const state = STATE_INFO[access.tenant.status as TenantState];
  return (
    <>
      <PageHeader title="Mise en ligne" description="Ce qu’il reste à faire pour que les clients puissent voir la carte et commander." />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Badge tone={state?.tone ?? 'neutral'}>{state?.label ?? access.tenant.status}</Badge>
        <span className="text-sm text-muted">{state?.hint}</span>
      </div>
      <Card title="Contrôle avant mise en ligne" description={access.role === 'operator' ? 'La mise en ligne se décide depuis la fiche du snack dans la console.' : 'La mise en ligne est décidée par l’équipe Winorder, une fois les points bloquants réglés.'}>
        <GoLivePanel results={results} />
        {access.role === 'operator' && (
          <p className="mt-5 text-sm">
            <Link href={`/console/snacks/${slug}`} className="font-bold text-accent hover:underline">Ouvrir la fiche dans la console</Link>
          </p>
        )}
      </Card>
    </>
  );
}
