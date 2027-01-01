import { Suspense, type ReactNode } from 'react';
import { listMySnacks, requireAccess } from '@/lib/auth';
import { activeAnnouncementsFor, countTenantUnread } from '@/lib/data/platform';
import { AdminNav } from '@/components/admin/admin-nav';
import { SectionTabs } from '@/components/admin/section-tabs';
import { AnnouncementBanner } from '@/components/announcement-banner';
import { ToastProvider } from '@/components/admin/toast';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export default function AdminLayout({ children, params }: LayoutProps<'/admin/[tenant]'>) {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Chargement…</div>}>
      <Shell params={params}>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ params, children }: { params: LayoutProps<'/admin/[tenant]'>['params']; children: ReactNode }) {
  const { tenant: slug } = await params;
  const access = await requireAccess(slug, 'manager');
  const [snacks, announcements, supportUnread] = await Promise.all([listMySnacks(), activeAnnouncementsFor(access.tenant.id), countTenantUnread(access.tenant.id)]);
  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col lg:flex-row">
        <AdminNav
          slug={slug}
          name={access.tenant.name}
          status={access.tenant.status}
          role={access.role}
          email={access.email}
          multi={snacks.length > 1 || access.role === 'operator'}
          supportUnread={supportUnread}
        />
        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-9">
          <div className="mx-auto max-w-6xl">
            {announcements.length > 0 && (
              <div className="mb-6">
                <AnnouncementBanner items={announcements} />
              </div>
            )}
            <SectionTabs slug={slug} operator={access.role === 'operator'} />
            {children}
          </div>
        </main>
      </div>
    </ToastProvider>
  );
}
