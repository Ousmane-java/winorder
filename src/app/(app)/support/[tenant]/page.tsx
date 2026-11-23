import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { requireOperational } from '@/lib/auth';
import { activeAnnouncementsFor, loadTenantSupport } from '@/lib/data/platform';
import { AnnouncementBanner } from '@/components/announcement-banner';
import { SupportCenter } from '@/components/support-center';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Support' };

export default function SupportPage(props: PageProps<'/support/[tenant]'>) {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Chargement…</div>}>
      <Support params={props.params} />
    </Suspense>
  );
}

async function Support({ params }: Pick<PageProps<'/support/[tenant]'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireOperational(slug, 'staff');
  const [tickets, announcements] = await Promise.all([loadTenantSupport(access.tenant.id), activeAnnouncementsFor(access.tenant.id)]);
  const back = access.role === 'staff' ? '/service/' + slug : '/admin/' + slug;
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 md:py-12">
      <Link href={back} className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        {access.tenant.name}
      </Link>
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">Support Winorder</h1>
        <p className="mt-1 text-[15px] text-muted">Écris-nous : panne, paiement, commandes, carte. Les messages urgents passent en premier.</p>
      </div>
      <AnnouncementBanner items={announcements} />
      <SupportCenter slug={slug} tickets={tickets} />
    </main>
  );
}
