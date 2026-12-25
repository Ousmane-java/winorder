import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { ALL_PAGE_SIZE, parseAllFilters, searchAllOrders } from '@/lib/data/platform';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { buttonClasses } from '@/components/ui/button';
import { Badge, Select } from '@/components/ui/field';
import { euro } from '@/components/admin/charts';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { OrderRowActions } from '@/components/console/order-actions';
import { ORDER_STATUS, ago } from '@/components/console/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Commandes' };

export default function OrdersPage(props: PageProps<'/console/orders'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Orders searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Orders({ searchParams }: Pick<PageProps<'/console/orders'>, 'searchParams'>) {
  await connection();
  const f = parseAllFilters(await searchParams);
  const [{ rows, total }, tenants] = await Promise.all([searchAllOrders(f), createSupabaseAdminClient().from('tenants').select('slug, name').order('name')]);
  const pages = Math.max(1, Math.ceil(total / ALL_PAGE_SIZE));
  const qs = (page: number) => new URLSearchParams({ range: f.range, status: f.status, pay: f.pay, tenant: f.tenant, q: f.q, page: String(page) }).toString();
  const exportQs = new URLSearchParams({ range: f.range, status: f.status, pay: f.pay, tenant: f.tenant, q: f.q }).toString();

  return (
    <>
      <PageHeader
        title="Commandes"
        description="Toutes les commandes de la plateforme : cherche par numéro ou prénom. Les téléphones des clients restent au snack."
        actions={
          <a href={'/console/orders/export?' + exportQs} className={buttonClasses('secondary', 'sm')}>
            <Download className="size-4" aria-hidden />
            Exporter en CSV
          </a>
        }
      />
      <form method="get" className="mb-4 grid gap-3 rounded-card border border-line bg-surface p-4 grid-cols-2 lg:grid-cols-7">
        <input name="q" defaultValue={f.q} placeholder="N° ou prénom du client" aria-label="Recherche" className="h-11 rounded-[10px] border border-line bg-surface px-3.5 text-[15px] col-span-2" />
        <Select name="tenant" defaultValue={f.tenant} aria-label="Snack">
          <option value="">Tous les snacks</option>
          {(tenants.data ?? []).map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.name}
            </option>
          ))}
        </Select>
        <Select name="range" defaultValue={f.range} aria-label="Période">
          <option value="today">Aujourd’hui</option>
          <option value="7d">7 jours</option>
          <option value="30d">30 jours</option>
          <option value="all">Tout</option>
        </Select>
        <Select name="status" defaultValue={f.status} aria-label="Statut">
          <option value="all">Tous statuts</option>
          <option value="active">En cours</option>
          <option value="completed">Remises</option>
          <option value="cancelled">Annulées</option>
          <option value="expired">Expirées</option>
        </Select>
        <Select name="pay" defaultValue={f.pay} aria-label="Paiement">
          <option value="all">Tous paiements</option>
          <option value="online">En ligne</option>
          <option value="counter">Comptoir</option>
        </Select>
        <button type="submit" className={buttonClasses('primary', 'md') + ' col-span-2 lg:col-span-1'}>
          Filtrer
        </button>
      </form>
      <p className="mb-3 text-sm text-muted">
        {total} commande{total > 1 ? 's' : ''}
      </p>
      <Card padded={false}>
        <ul className="divide-y divide-line">
          {rows.length === 0 && <li className="p-6 text-sm text-muted">Aucune commande avec ces filtres.</li>}
          {rows.map((o) => {
            const st = ORDER_STATUS[o.status] ?? { label: o.status, tone: 'neutral' as const };
            const active = ['awaiting_payment', 'preparing', 'ready'].includes(o.status);
            return (
              <li key={o.id} className="space-y-2 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14.5px]">
                  <span className="w-12 font-bold tabular-nums">#{o.number}</span>
                  <span className="min-w-0 flex-1 basis-[calc(100%-4rem)] sm:basis-0">
                    <strong>{o.customer}</strong>{' '}
                    <span className="text-muted">
                      ·{' '}
                      <Link href={'/console/snacks/' + o.tenantSlug} className="hover:text-accent">
                        {o.tenantName}
                      </Link>
                      {o.phone ? ' · ' + o.phone : ''}
                    </span>
                  </span>
                  <Badge tone={o.method === 'online' ? 'accent' : 'neutral'}>{o.method === 'online' ? 'En ligne' : 'Comptoir'}</Badge>
                  {o.paymentStatus === 'refunded' && <Badge tone="warn">Remboursée</Badge>}
                  <Badge tone={st.tone}>{st.label}</Badge>
                  <strong className="ml-auto w-20 text-right tabular-nums sm:ml-0">{euro(o.totalCents)}</strong>
                  <span className="w-24 text-right text-xs text-muted">{ago(o.createdAt)}</span>
                </div>
                {o.summary && <p className="line-clamp-2 text-sm text-muted sm:line-clamp-1">{o.summary}</p>}
                <OrderRowActions id={o.id} slug={o.tenantSlug} active={active} paid={o.paymentStatus === 'paid'} online={o.method === 'online'} hasDevice={o.hasDevice} />
              </li>
            );
          })}
        </ul>
      </Card>
      {pages > 1 && (
        <nav className="mt-5 flex items-center justify-between text-sm font-semibold" aria-label="Pagination">
          {f.page > 1 ? (
            <Link href={'/console/orders?' + qs(f.page - 1)} className="rounded-full border border-line px-4 py-2 hover:border-ink/30">
              ← Précédent
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Page {f.page} / {pages}
          </span>
          {f.page < pages ? (
            <Link href={'/console/orders?' + qs(f.page + 1)} className="rounded-full border border-line px-4 py-2 hover:border-ink/30">
              Suivant →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
