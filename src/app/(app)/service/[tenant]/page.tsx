import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireAccess } from '@/lib/auth';
import { auditAccess } from '@/lib/audit';
import { loadBoardState } from '@/lib/data/board';
import { activeAnnouncementsFor, countTenantUnread } from '@/lib/data/platform';
import { AnnouncementBanner } from '@/components/announcement-banner';
import { ServiceBoard } from '@/components/service/service-board';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Service' };

export default function ServicePage(props: PageProps<'/service/[tenant]'>) {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Chargement du service…</div>}>
      <Service params={props.params} />
    </Suspense>
  );
}

async function Service({ params }: Pick<PageProps<'/service/[tenant]'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireAccess(slug, 'staff');
  // Winorder peut lancer l’écran d’un snack : chaque ouverture est inscrite au journal
  if (access.role === 'operator') await auditAccess(access, 'service.opened');
  const [initial, announcements, supportUnread] = await Promise.all([loadBoardState(access.tenant), activeAnnouncementsFor(access.tenant.id), countTenantUnread(access.tenant.id)]);
  return (
    <>
      {announcements.length > 0 && (
        <div className="px-3 pt-3">
          <AnnouncementBanner items={announcements} />
        </div>
      )}
      <ServiceBoard
        slug={slug}
        tenantId={access.tenant.id}
        tenantName={access.tenant.name}
        role={access.role}
        initial={initial}
        supportUnread={supportUnread}
      />
    </>
  );
}
