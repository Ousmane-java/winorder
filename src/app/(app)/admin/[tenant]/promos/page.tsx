import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireOperational } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { todayIn } from '@/lib/service';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { PromosEditor, type PromoItem } from '@/components/admin/promos-editor';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Codes promo' };

export default function PromosPage(props: PageProps<'/admin/[tenant]/promos'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Promos params={props.params} />
    </Suspense>
  );
}

async function Promos({ params }: Pick<PageProps<'/admin/[tenant]/promos'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireOperational(slug, 'manager');
  const { data } = await createSupabaseAdminClient().from('promo_codes').select('*').eq('tenant_id', access.tenant.id).order('created_at', { ascending: false });
  const items: PromoItem[] = (data ?? []).map((p) => ({
    id: p.id,
    code: p.code,
    kind: p.kind as PromoItem['kind'],
    value: p.value,
    minOrderCents: p.min_order_cents,
    startsOn: p.starts_on,
    endsOn: p.ends_on,
    maxUses: p.max_uses,
    usesCount: p.uses_count,
    active: p.active,
  }));
  return (
    <>
      <PageHeader title="Codes promo" description="Offre une réduction à tes clients : un pourcentage ou un montant, avec un minimum de commande, des dates et un nombre d’utilisations. Le client saisit son code au moment de commander." />
      <PromosEditor slug={slug} items={items} today={todayIn(access.tenant.timezone)} />
    </>
  );
}
