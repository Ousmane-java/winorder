import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { requireOperational } from '@/lib/auth';
import { asLocalized } from '@/lib/data/catalog';
import { toPublicTenant } from '@/lib/data/tenant';
import { parseClosures, todayIn } from '@/lib/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { AnnouncementsInput } from '@/app/actions/admin/announcements';
import { AnnouncementsEditor } from '@/components/admin/announcements-editor';
import { ClosuresCard } from '@/components/admin/closures-card';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Annonces' };

export default function AnnouncementsPage(props: PageProps<'/admin/[tenant]/announcements'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Announcements params={props.params} />
    </Suspense>
  );
}

async function Announcements({ params }: Pick<PageProps<'/admin/[tenant]/announcements'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireOperational(slug, 'manager');
  const t = toPublicTenant(access.tenant);
  const { data: unavailable } = await createSupabaseAdminClient()
    .from('products')
    .select('id, name')
    .eq('tenant_id', access.tenant.id)
    .eq('is_available', false)
    .order('sort_order');
  const initial: AnnouncementsInput = {
    notice: { text: { fr: t.content.notice?.text.fr ?? '', en: t.content.notice?.text.en }, until: t.content.notice?.until ?? '' },
    cartMessage: { fr: t.content.cartMessage?.fr ?? '', en: t.content.cartMessage?.en },
  };
  return (
    <>
      <PageHeader title="Annonces" description="Tout ce qui change souvent et que tes clients doivent savoir : promo du jour, plat épuisé, congés. Visible tout de suite, en français et en anglais." />
      <div className="space-y-6">
        <AnnouncementsEditor slug={slug} initial={initial} />
        <ClosuresCard slug={slug} initial={parseClosures(t.closures)} today={todayIn(t.timezone)} />
        <Card title="Produits indisponibles" description="Un produit épuisé reste visible sur ta carte, grisé, et ne peut pas être commandé.">
          {(unavailable ?? []).length === 0 ? (
            <p className="text-sm text-muted">Tous tes produits sont disponibles.</p>
          ) : (
            <ul className="mb-4 flex flex-wrap gap-2">
              {(unavailable ?? []).map((p) => (
                <li key={p.id} className="rounded-full bg-warn-soft px-3 py-1.5 text-sm font-semibold text-warn">
                  {asLocalized(p.name).fr}
                </li>
              ))}
            </ul>
          )}
          <Link href={`/admin/${slug}/catalog`} className="text-sm font-bold text-accent hover:underline">
            Gérer la disponibilité dans le catalogue →
          </Link>
        </Card>
      </div>
    </>
  );
}
