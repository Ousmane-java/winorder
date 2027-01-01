import { Suspense, type ReactNode } from 'react';
import { requireOperator } from '@/lib/auth';
import { countUnreadTickets, loadAlerts } from '@/lib/data/platform';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { ConsoleNav } from '@/components/console/console-nav';
import { AlertWatcher } from '@/components/console/live';
import { ToastProvider } from '@/components/admin/toast';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Chargement…</div>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: ReactNode }) {
  const user = await requireOperator();
  const [alerts, tickets, leads] = await Promise.all([
    loadAlerts(),
    countUnreadTickets(),
    createSupabaseAdminClient().from('demo_requests').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ]);
  const critical = alerts.filter((a) => a.severity === 'critical').length;
  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col lg:flex-row">
        <ConsoleNav email={user.email ?? ''} counts={{ critical, alerts: alerts.length, support: tickets.operator, leads: leads.count ?? 0 }} />
        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-9 print:p-0">
          <div className="mx-auto max-w-6xl print:max-w-none">
            <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
            <form action="/console/search" method="get" role="search" className="min-w-0 flex-1 basis-64">
              <input name="q" aria-label="Rechercher dans la console" placeholder="Restaurant, compte, conversation…" className="h-11 w-full max-w-xl rounded-full border border-line bg-surface px-5 text-[14.5px] focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15" />
            </form>
            <AlertWatcher critical={critical} />
            </div>
            {children}
          </div>
        </main>
      </div>
    </ToastProvider>
  );
}
