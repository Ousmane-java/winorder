import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { loadLeadFunnel } from '@/lib/data/platform';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { Card, PageHeader, PageSkeleton, Stat } from '@/components/admin/ui';
import { LeadList, type Lead } from '@/components/admin/lead-list';
import { LiveRefresh } from '@/components/console/live';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Demandes de démo' };

export default function LeadsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Leads />
    </Suspense>
  );
}

async function Leads() {
  await connection();
  const [{ data }, funnel] = await Promise.all([createSupabaseAdminClient().from('demo_requests').select('*').order('created_at', { ascending: false }).limit(200), loadLeadFunnel()]);
  const leads: Lead[] = (data ?? []).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    name: r.name,
    snack: r.snack_name,
    city: r.city,
    phone: r.phone,
    email: r.email,
    method: r.current_method,
    message: r.message,
    source: r.source,
    status: r.status as Lead['status'],
    note: r.operator_note ?? '',
  }));
  const total = Object.values(funnel).reduce((n, v) => n + v, 0);
  const pct = (n: number) => (total === 0 ? '0 %' : Math.round((n / total) * 100) + ' %');
  const demoOrBetter = funnel.demo_done + funnel.won;
  return (
    <>
      <PageHeader title="Demandes de démo" description="Reçues depuis le site Winorder (français et anglais). Réponds sous 24 h : c’est ta promesse." actions={<LiveRefresh seconds={30} />} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
        <Stat label="Nouvelles" value={String(funnel.new)} hint={funnel.new > 0 ? 'à contacter' : 'tout est traité'} tone={funnel.new > 0 ? 'down' : 'up'} />
        <Stat label="Contactées" value={String(funnel.contacted)} hint={pct(funnel.contacted)} />
        <Stat label="Démo faite" value={String(funnel.demo_done)} hint={pct(funnel.demo_done)} />
        <Stat label="Devenues clientes" value={String(funnel.won)} hint={pct(funnel.won)} tone="up" />
        <Stat label="Perdues" value={String(funnel.lost)} hint={pct(funnel.lost)} />
      </div>
      <Card title="Entonnoir" description="De la demande au client." className="mt-6">
        <div className="space-y-2.5">
          {[
            ['Demandes reçues', total],
            ['Contactées ou plus loin', total - funnel.new],
            ['Démo faite ou plus loin', demoOrBetter],
            ['Clientes', funnel.won],
          ].map(([label, value]) => (
            <div key={label as string} className="flex items-center gap-3 text-sm">
              <span className="w-52 shrink-0 font-semibold">{label}</span>
              <span className="h-3 flex-1 overflow-hidden rounded-full bg-ink/10">
                <span className="block h-full rounded-full bg-accent transition-all" style={{ width: (total === 0 ? 0 : ((value as number) / total) * 100) + '%' }} />
              </span>
              <span className="w-10 text-right font-bold tabular-nums">{value as number}</span>
            </div>
          ))}
        </div>
      </Card>
      <div className="mt-6">
        <LeadList leads={leads} />
      </div>
    </>
  );
}
