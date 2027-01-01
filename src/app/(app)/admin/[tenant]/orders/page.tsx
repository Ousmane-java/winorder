import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { requireAccess } from '@/lib/auth';
import { auditAccess } from '@/lib/audit';
import { loc } from '@/i18n/config';
import { PAGE_SIZE, parseFilters, searchOrders, summarizeFilteredOrders, type OrderFilters } from '@/lib/data/orders-admin';
import { formatClock, formatWhen } from '@/lib/service';
import { expireStaleOrders } from '@/lib/data/board';
import { deviceStates } from '@/lib/orders/block';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { cn, formatPrice } from '@/lib/utils';
import { buttonClasses } from '@/components/ui/button';
import { Badge } from '@/components/ui/field';
import { OrderCancel } from '@/components/admin/order-cancel';
import { OrderDevice } from '@/components/admin/order-device';
import { OrderUncollect } from '@/components/admin/order-uncollect';
import { EmptyState, PageHeader, PageSkeleton } from '@/components/admin/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Commandes' };

const STATUS: Record<string, { label: string; tone: 'neutral' | 'ok' | 'warn' | 'danger' | 'accent' }> = {
  awaiting_payment: { label: 'À encaisser', tone: 'warn' },
  preparing: { label: 'En préparation', tone: 'accent' },
  ready: { label: 'Prête', tone: 'ok' },
  completed: { label: 'Remise', tone: 'ok' },
  cancelled: { label: 'Annulée', tone: 'danger' },
  expired: { label: 'Expirée', tone: 'neutral' },
};

const PAYMENT: Record<string, string> = { unpaid: 'pas encore payée', paid: 'payée', refunded: 'remboursée' };

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-32 shrink-0 font-semibold text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 font-semibold">{children}</dd>
    </div>
  );
}

const fmtDay = (ymd: string) => new Date(ymd + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const selectCls =
  'h-11 w-full min-w-0 appearance-none rounded-[10px] sm:w-auto border border-line bg-surface px-3.5 pr-9 text-[15px] focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15';

export default function OrdersPage(props: PageProps<'/admin/[tenant]/orders'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Orders params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

function qs(f: OrderFilters, patch: Partial<OrderFilters>) {
  const next = { ...f, ...patch };
  const p = new URLSearchParams();
  if (next.range === 'custom') {
    p.set('from', next.from);
    p.set('to', next.to);
  } else if (next.range !== '7d') p.set('range', next.range);
  if (next.status !== 'all') p.set('status', next.status);
  if (next.pay !== 'all') p.set('pay', next.pay);
  if (next.q) p.set('q', next.q);
  if (next.page > 1) p.set('page', String(next.page));
  const s = p.toString();
  return s ? '?' + s : '';
}

async function Orders({ params, searchParams }: Pick<PageProps<'/admin/[tenant]/orders'>, 'params' | 'searchParams'>) {
  const { tenant: slug } = await params;
  const access = await requireAccess(slug, 'manager');
  // Winorder consulte la liste (c'est noté au journal) ; annuler, rembourser, bloquer et exporter restent au gérant
  const operator = access.role === 'operator';
  if (operator) await auditAccess(access, 'orders.viewed');
  const f = parseFilters(await searchParams);
  await expireStaleOrders(access.tenant.id, access.tenant.counter_expiry_minutes);
  const [{ rows, total }, summary] = await Promise.all([searchOrders(access.tenant, f), summarizeFilteredOrders(access.tenant, f)]);
  const devices = await deviceStates(createSupabaseAdminClient(), access.tenant.id, rows.map((o) => o.id));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const base = '/admin/' + slug + '/orders';
  const tz = access.tenant.timezone;
  const canRefund = !operator;

  return (
    <>
      <PageHeader
        title="Commandes"
        actions={
          operator ? undefined : (
            <a href={base + '/export' + qs(f, { page: 1 })} className={buttonClasses('secondary', 'md')}>
              <Download className="size-4" aria-hidden />
              Exporter en CSV
            </a>
          )
        }
      />

      <form method="get" className="mb-4 grid grid-cols-2 items-center gap-2 rounded-card border border-line bg-surface p-3 sm:flex sm:flex-wrap sm:gap-3 sm:p-4">
        <input
          name="q"
          defaultValue={f.q}
          placeholder="Prénom, téléphone ou n° de commande"
          aria-label="Rechercher"
          className="col-span-2 h-11 min-w-0 flex-1 basis-56 rounded-[10px] border border-line bg-surface px-3.5 text-[15px] focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
        />
        {f.range === 'custom' && (
          <>
            <input type="hidden" name="from" value={f.from} />
            <input type="hidden" name="to" value={f.to} />
          </>
        )}
        <select name="range" defaultValue={f.range} aria-label="Période" className={selectCls}>
          {f.range === 'custom' && <option value="custom">{f.from === f.to ? fmtDay(f.from) : `${fmtDay(f.from)} → ${fmtDay(f.to)}`}</option>}
          <option value="today">Aujourd’hui</option>
          <option value="7d">7 derniers jours</option>
          <option value="30d">30 derniers jours</option>
          <option value="all">Tout</option>
        </select>
        <select name="status" defaultValue={f.status} aria-label="Statut" className={selectCls}>
          <option value="all">Tous les statuts</option>
          <option value="active">En cours</option>
          <option value="completed">Remises</option>
          <option value="cancelled">Annulées</option>
          <option value="expired">Expirées</option>
        </select>
        <select name="pay" defaultValue={f.pay} aria-label="Paiement" className={selectCls}>
          <option value="all">Tous les paiements</option>
          <option value="counter">Au comptoir</option>
          <option value="online">En ligne</option>
        </select>
        <button type="submit" className={buttonClasses('primary', 'md')}>
          Filtrer
        </button>
        <Link href={base} className={buttonClasses('ghost', 'md')}>
          Réinitialiser
        </Link>
      </form>

      {total > 0 && (
        <p className="mb-4 rounded-card border border-line bg-surface px-5 py-3.5 text-[15px]" aria-live="polite">
          <strong className="font-extrabold">{summary.count} commande{summary.count > 1 ? 's' : ''}</strong> · encaissé{' '}
          <strong className="font-extrabold tabular-nums">{formatPrice(summary.collected.cents)}</strong>
          <span className="text-muted">
            {' '}({summary.collected.orders} commande{summary.collected.orders > 1 ? 's' : ''} : {formatPrice(summary.online.cents)} en ligne, {formatPrice(summary.counter.cents)} au comptoir)
          </span>
          {summary.pending.orders > 0 && (
            <span className="text-warn"> · {summary.pending.orders} en attente d’encaissement ({formatPrice(summary.pending.cents)})</span>
          )}
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState title="Aucune commande" text="Aucune commande ne correspond à ces filtres." />
      ) : (
        <div className="overflow-hidden rounded-card border border-line bg-surface">
          <div className="hidden grid-cols-[3rem_7rem_minmax(0,1fr)_5rem_6rem_4.5rem] gap-3 border-b border-line px-5 py-3 md:grid">
            {['N°', 'Date', 'Client', 'Paiement', 'Statut', 'Total'].map((h, i) => (
              <span key={h} className={cn('text-xs font-bold uppercase tracking-wide text-muted', i === 5 && 'text-right')}>
                {h}
              </span>
            ))}
          </div>
          <ul className="divide-y divide-line">
            {rows.map((o) => {
              const st = STATUS[o.status] ?? { label: o.status, tone: 'neutral' as const };
              const open = ['awaiting_payment', 'preparing', 'ready'].includes(o.status);
              return (
                <li key={o.id}>
                  <details className="group">
                    <summary className="grid cursor-pointer list-none grid-cols-2 items-center gap-x-3 gap-y-1 px-5 py-3.5 transition hover:bg-bg md:grid-cols-[3rem_7rem_minmax(0,1fr)_5rem_6rem_4.5rem] [&::-webkit-details-marker]:hidden">
                      <span className="font-extrabold tabular-nums">#{o.number}</span>
                      <span className="text-sm text-muted md:text-[15px]">
                        {new Date(o.createdAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', timeZone: tz })} ·{' '}
                        {formatClock(new Date(o.createdAt), tz, 'fr')}
                      </span>
                      <span className="col-span-2 min-w-0 truncate font-semibold md:col-span-1">
                        {o.customerName}
                        <span className="block truncate text-sm font-normal text-muted">
                          {o.diningMode === 'dine_in' ? 'sur place' : 'à emporter'}
                          {o.customerPhone ? ` · ${o.customerPhone}` : ''}
                        </span>
                      </span>
                      <span className="text-sm">{o.paymentMethod === 'online' ? 'En ligne' : 'Comptoir'}</span>
                      <span>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </span>
                      <span className="col-start-2 row-start-1 text-right font-extrabold tabular-nums md:col-start-auto md:row-start-auto">
                        {formatPrice(o.totalCents)}
                      </span>
                    </summary>
                    <div className="space-y-4 border-t border-line bg-bg px-5 py-4">
                      <dl className="grid gap-x-6 gap-y-2 rounded-[10px] border border-line bg-surface px-4 py-3 text-[15px] sm:grid-cols-2">
                        <Info label="Client">{o.customerName}</Info>
                        <Info label="Téléphone">
                          {o.customerPhone ? (
                            <a href={`tel:${o.customerPhone.replace(/[^\d+]/g, '')}`} className="font-bold text-accent underline underline-offset-4">{o.customerPhone}</a>
                          ) : (
                            <span className="text-muted">non donné</span>
                          )}
                        </Info>
                        <Info label="Commandée le">
                          {new Date(o.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: tz })} à {formatClock(new Date(o.createdAt), tz, 'fr')}
                        </Info>
                        {o.scheduledFor && <Info label="Voulue pour">{formatWhen(new Date(o.scheduledFor), tz, 'fr')}</Info>}
                        <Info label="Retrait">{o.diningMode === 'dine_in' ? 'Sur place' : 'À emporter'}{o.tableLabel ? ` · table ${o.tableLabel}` : ''}</Info>
                        <Info label="Paiement">
                          {o.paymentMethod === 'online' ? 'En ligne' : 'Au comptoir'} ·{' '}
                          {o.paymentStatus === 'unpaid' && (o.status === 'cancelled' || o.status === 'expired') ? 'jamais payée' : PAYMENT[o.paymentStatus] ?? o.paymentStatus}
                        </Info>
                        {o.discountCents > 0 && <Info label="Code promo">{o.promoCode} · −{formatPrice(o.discountCents)}</Info>}
                      </dl>
                      <ul className="space-y-2">
                        {o.items.map((item, i) => (
                          <li key={i} className="flex justify-between gap-4 text-[15px]">
                            <div>
                              <p className="font-bold">
                                {item.quantity}× {loc(item.name, 'fr')}
                                {item.isMenu && <span className="ml-2 text-xs font-extrabold uppercase text-accent">Menu</span>}
                              </p>
                              {item.selections.length > 0 && (
                                <p className="text-sm text-muted">
                                  {item.selections
                                    .map((g) => g.options.map((x) => (x.qty > 1 ? x.qty + '× ' : '') + loc(x.name, 'fr')).join(', '))
                                    .join(' · ')}
                                </p>
                              )}
                              {item.removed.length > 0 && (
                                <p className="text-sm font-semibold text-danger">{item.removed.map((r) => 'Sans ' + loc(r, 'fr')).join(' · ')}</p>
                              )}
                              {item.note && <p className="text-sm italic text-muted">« {item.note} »</p>}
                            </div>
                            <span className="shrink-0 font-semibold tabular-nums">{formatPrice(item.lineTotalCents)}</span>
                          </li>
                        ))}
                      </ul>
                      {o.note && <p className="rounded-[10px] bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">« {o.note} »</p>}
                      {canRefund && o.paymentMethod === 'counter' && o.paymentStatus === 'paid' && (o.status === 'preparing' || o.status === 'ready') && (
                        <OrderUncollect slug={slug} orderId={o.id} number={o.number} />
                      )}
                      {open && canRefund && <OrderCancel slug={slug} orderId={o.id} paid={o.paymentStatus === 'paid'} online={o.paymentMethod === 'online'} />}
                      {canRefund && devices.has(o.id) && <OrderDevice slug={slug} orderId={o.id} blocked={devices.get(o.id) === 'blocked'} />}
                      {o.paymentStatus === 'refunded' && (
                        <p className="text-sm font-semibold text-muted">
                          {o.paymentMethod === 'online'
                            ? 'Paiement déjà remboursé sur la carte du client : rien à rendre.'
                            : 'Annulée après paiement au comptoir : l’argent est à rendre au client.'}
                        </p>
                      )}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {pages > 1 && (
        <nav className="mt-5 flex items-center justify-between" aria-label="Pagination">
          <Link
            aria-disabled={f.page <= 1}
            href={base + qs(f, { page: Math.max(1, f.page - 1) })}
            className={cn(buttonClasses('secondary', 'sm'), f.page <= 1 && 'pointer-events-none opacity-40')}
          >
            <ChevronLeft className="size-4" aria-hidden />
            Précédent
          </Link>
          <span className="text-sm font-semibold text-muted">
            Page {f.page} sur {pages} · {total} commande{total > 1 ? 's' : ''}
          </span>
          <Link
            aria-disabled={f.page >= pages}
            href={base + qs(f, { page: Math.min(pages, f.page + 1) })}
            className={cn(buttonClasses('secondary', 'sm'), f.page >= pages && 'pointer-events-none opacity-40')}
          >
            Suivant
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </nav>
      )}
    </>
  );
}
