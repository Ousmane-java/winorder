import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { loadAnnouncements } from '@/lib/data/platform';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { Badge } from '@/components/ui/field';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { AnnouncementForm, AnnouncementRow } from '@/components/console/announcement-ui';
import { ago, isPast } from '@/components/console/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Annonces' };

export default function AnnouncementsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Announcements />
    </Suspense>
  );
}

const LEVEL = { info: ['Information', 'neutral'], warning: ['À noter', 'warn'], critical: ['Important', 'danger'] } as const;

async function Announcements() {
  await connection();
  const [items, tenants] = await Promise.all([loadAnnouncements(), createSupabaseAdminClient().from('tenants').select('slug, name').order('name')]);
  return (
    <>
      <PageHeader title="Annonces" description="Un message affiché en haut de l’espace de tes snacks (administration et écran de service) : maintenance, nouveauté, rappel." />
      <Card title="Nouvelle annonce" className="mb-6">
        <AnnouncementForm tenants={tenants.data ?? []} />
      </Card>
      <Card title="Annonces publiées" padded={false}>
        <ul className="divide-y divide-line">
          {items.length === 0 && <li className="p-6 text-sm text-muted">Aucune annonce.</li>}
          {items.map((a) => {
            const [label, tone] = LEVEL[a.level];
            const expired = isPast(a.expiresAt);
            return (
              <li key={a.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    {a.title}
                    <Badge tone={tone}>{label}</Badge>
                    <Badge tone="neutral">{a.tenantName ?? 'Tous les snacks'}</Badge>
                    {expired && <Badge tone="neutral">Expirée</Badge>}
                  </p>
                  {a.body && <p className="mt-1 text-sm text-muted">{a.body}</p>}
                  <p className="mt-1 text-xs text-muted">Publiée {ago(a.createdAt)}{a.expiresAt ? ' · expire ' + new Date(a.expiresAt).toLocaleString('fr-FR') : ''}</p>
                </div>
                <AnnouncementRow id={a.id} active={a.active} />
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
