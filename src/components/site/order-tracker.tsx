'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Bell, CalendarClock, ChefHat, Clock, Hourglass, Phone, RotateCcw, ShoppingBag, Utensils, XCircle, BellRing, PartyPopper } from 'lucide-react';
import { fmt } from '@/i18n/dictionaries';
import { loc } from '@/i18n/config';
import type { PublicOrder } from '@/lib/data/orders';
import { formatClock, formatWhen } from '@/lib/service';
import { cn, formatPrice } from '@/lib/utils';
import { checkPayment } from '@/app/actions/payments';
import { cancelMyOrder } from '@/app/actions/orders';
import { historyStore, type HistoryEntry } from '@/lib/order-history';
import { buttonClasses } from '@/components/ui/button';
import { ItemImage } from './item-image';
import { PayPanel } from './pay-panel';
import { useReorder } from './recent-orders';
import { useSite } from './site-context';
import { useReadyAlert } from './use-ready-alert';

const ACTIVE = ['awaiting_payment', 'preparing', 'ready'];
/** Boutons du bas : le texte tient toujours sur une seule ligne. */
const ACTION = 'min-w-0 whitespace-nowrap sm:w-auto sm:flex-auto sm:px-4 sm:text-[15px]';

export function OrderTracker({ initial, token }: { initial: PublicOrder; token: string }) {
  const { dict, href, locale, tenant } = useSite();
  const [order, setOrder] = useState(initial);
  const [offline, setOffline] = useState(false);

  const refetch = useCallback(async () => {
    try {
      const res = await fetch(`/api/orders/${token}`, { cache: 'no-store' });
      if (res.ok) {
        setOrder((await res.json()) as PublicOrder);
        setOffline(false);
      } else if (res.status !== 404) setOffline(true);
    } catch {
      setOffline(true);
    }
  }, [token]);

  useEffect(() => {
    if (!ACTIVE.includes(order.status)) return;
    const timer = setInterval(() => void refetch(), 4000);
    return () => clearInterval(timer);
  }, [order.status, refetch]);

  // retour de la banque (3D Secure, Apple Pay…) : on vérifie le paiement auprès de Stripe puis on actualise
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('payment_intent')) return;
    window.history.replaceState(null, '', window.location.pathname);
    void checkPayment(token).then(() => refetch());
  }, [token, refetch]);

  // alerte quand la commande devient prête : son, vibration, titre clignotant, notification si autorisée
  const ready = useReadyAlert({
    status: order.status,
    active: ACTIVE.includes(order.status),
    title: dict.order.alertNotifTitle,
    body: fmt(dict.order.alertNotifBody, { name: order.customerName }),
  });

  const s = order.status;
  const needsPay = order.paymentMethod === 'online' && s === 'awaiting_payment' && order.paymentStatus === 'unpaid';
  // programmée pour plus tard : on ne dit pas « en préparation » des heures à l'avance
  const statusInfo = {
    awaiting_payment: { icon: Hourglass, title: dict.order.statusAwaiting, hint: dict.order.statusAwaitingHint, tone: 'warn' },
    preparing: { icon: ChefHat, title: dict.order.statusPreparing, hint: '', tone: 'accent' },
    ready: { icon: BellRing, title: dict.order.statusReady, hint: '', tone: 'ok' },
    completed: { icon: PartyPopper, title: dict.order.statusCompleted, hint: dict.order.statusCompletedHint, tone: 'ok' },
    cancelled: { icon: XCircle, title: dict.order.statusCancelled, hint: fmt(dict.order.statusCancelledHint, { name: tenant.name }), tone: 'danger' },
    expired: { icon: XCircle, title: dict.order.statusExpired, hint: dict.order.statusExpiredHint, tone: 'danger' },
  }[s] ?? { icon: Hourglass, title: s, hint: '', tone: 'accent' };
  const info = order.upcoming ? { icon: CalendarClock, title: dict.order.statusScheduled, hint: '', tone: 'accent' } : statusInfo;
  const Icon = info.icon;

  const stepIndex = s === 'awaiting_payment' || order.upcoming ? 0 : s === 'preparing' ? 1 : s === 'ready' || s === 'completed' ? 2 : -1;
  // une commande pour plus tard affiche son heure demandée, pas un compte à rebours
  const showEta = s === 'preparing' && order.estimatedReadyAt && !order.scheduledFor;
  const hint = s === 'cancelled' && order.cancelledBy === 'customer' ? dict.order.cancelledByYou : info.hint;

  const toneClasses = {
    warn: 'bg-warn-soft text-warn',
    accent: 'bg-accent-soft text-accent-ink',
    ok: 'bg-ok-soft text-ok',
    danger: 'bg-danger-soft text-danger',
  } as const;

  if (needsPay) {
    return (
      <div className="mx-auto max-w-xl px-4 pb-12 pt-8 md:pt-12">
        <h1 className="heading mb-5 text-3xl">{dict.pay.waitingTitle}</h1>
        {order.scheduledFor && (
          <p className="mb-4 flex items-center gap-2 rounded-[10px] bg-accent-soft px-3.5 py-2.5 text-sm font-bold text-accent-ink">
            <CalendarClock className="size-4 shrink-0" aria-hidden />
            {fmt(order.diningMode === 'dine_in' ? dict.order.scheduledAtDineIn : dict.order.scheduledAt, { time: formatWhen(new Date(order.scheduledFor), order.tenant.timezone, locale) })}
          </p>
        )}
        <PayPanel token={token} amountCents={order.totalCents} payBy={order.payBy} canSwitchToCounter={order.canPayAtCounter} onSettled={refetch} />
        <OrderLines order={order} />
        <CancelBox order={order} token={token} onDone={refetch} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 pb-12 pt-8 md:pt-12">
      {offline && ACTIVE.includes(s) && (
        <p role="status" className="mb-3 rounded-[10px] bg-warn-soft px-3.5 py-2.5 text-center text-sm font-semibold text-warn">
          {dict.order.offline}
        </p>
      )}
      <div
        className={cn(
          'rounded-card border bg-surface p-6 text-center md:p-8',
          s === 'ready' ? 'border-ok shadow-lg shadow-ok/10' : 'border-line',
        )}
      >
        <p className="text-sm font-bold uppercase tracking-[0.14em] text-muted">{fmt(dict.order.title, { n: order.number })}</p>
        <p className="heading mt-1 text-[clamp(4rem,18vw,6.5rem)] leading-none tabular-nums">{order.number}</p>
        <p className="mt-2 text-lg font-semibold">{fmt(dict.order.thanks, { name: order.customerName })}</p>

        {(order.tableLabel || (order.scheduledFor && (s === 'preparing' || s === 'awaiting_payment'))) && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {order.tableLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.07] px-3.5 py-1.5 text-sm font-bold">
                <Utensils className="size-4" aria-hidden />
                {fmt(dict.order.table, { n: order.tableLabel })}
              </span>
            )}
            {order.scheduledFor && (s === 'preparing' || s === 'awaiting_payment') && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3.5 py-1.5 text-sm font-bold text-accent-ink">
                <CalendarClock className="size-4" aria-hidden />
                {fmt(order.diningMode === 'dine_in' ? dict.order.scheduledAtDineIn : dict.order.scheduledAt, { time: formatWhen(new Date(order.scheduledFor), order.tenant.timezone, locale) })}
              </span>
            )}
          </div>
        )}

        {stepIndex >= 0 && <Journey status={s} item={order.items[0]} stepIndex={stepIndex} />}

        <div className={cn('mx-auto mt-5 flex w-fit items-center gap-3 rounded-full px-5 py-3 transition-colors duration-700', toneClasses[info.tone as keyof typeof toneClasses], s === 'ready' && 'anim-pulse')}>
          <Icon className="size-6" aria-hidden />
          <span className="text-lg font-extrabold">{info.title}</span>
        </div>
        {hint && <p className="mx-auto mt-3 max-w-sm text-[15px] leading-snug text-muted">{hint}</p>}

        {showEta && <EtaRing from={order.paidAt ?? order.createdAt} to={order.estimatedReadyAt!} timezone={order.tenant.timezone} dineIn={order.diningMode === 'dine_in'} />}
      </div>

      <OrderLines order={order} />

      {ACTIVE.includes(s) && (
        <div className="mt-4 space-y-2 text-center">
          {s !== 'ready' && <p className="text-sm text-muted">{dict.order.alertSound}</p>}
          {s !== 'ready' && ready.permission === 'default' && (
            <button
              type="button"
              onClick={() => void ready.requestPermission()}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 text-sm font-bold transition hover:border-accent hover:text-accent-ink"
            >
              <Bell className="size-4" aria-hidden />
              {dict.order.alertEnable}
            </button>
          )}
          {s !== 'ready' && ready.permission === 'granted' && (
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-ok">
              <Bell className="size-4" aria-hidden />
              {dict.order.alertOn}
            </p>
          )}
        </div>
      )}

      <CancelBox order={order} token={token} onDone={refetch} />

      {/* Téléphone : un bouton par ligne, « Nouvelle commande » en premier. Écran large : les trois côte à côte,
          en débordant un peu de la colonne ; un très long nom de snack passe à la ligne sans couper les mots. */}
      <div className="mt-6 flex flex-col gap-3 sm:-mx-8 sm:flex-row sm:flex-wrap sm:justify-center">
        {order.tenant.phone && (
          <a href={`tel:${order.tenant.phone.replace(/[^\d+]/g, '')}`} className={cn(buttonClasses('secondary', 'lg', true), ACTION)}>
            <Phone className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{fmt(dict.order.callUs, { name: order.tenant.name })}</span>
          </a>
        )}
        <ReorderButton token={token} slug={order.tenant.slug} />
        <Link href={href('#menu')} className={cn(buttonClasses('primary', 'lg', true), ACTION, 'order-first sm:order-none')}>
          <ShoppingBag className="size-4 shrink-0" aria-hidden />
          {dict.order.newOrder}
        </Link>
      </div>
    </div>
  );
}

// toujours le même tableau vide : React exige un résultat stable côté serveur
const NO_HISTORY: HistoryEntry[] = [];

/** « Recommander » : remet les choix de CETTE commande dans le panier (si elle a été passée depuis cet appareil). */
function ReorderButton({ token, slug }: { token: string; slug: string }) {
  const { dict } = useSite();
  const history = useSyncExternalStore(
    historyStore.subscribe,
    () => historyStore.get(slug),
    () => NO_HISTORY,
  );
  const { run, message, disabled } = useReorder();
  const entry = history.find((e) => e.token === token);
  if (!entry) return null;
  return (
    <div className="flex flex-col gap-2 sm:contents">
      <button type="button" disabled={disabled} onClick={() => run(entry)} className={cn(buttonClasses('secondary', 'lg', true), ACTION, 'disabled:opacity-45')}>
        <RotateCcw className="size-4 shrink-0" aria-hidden />
        {dict.order.reorder}
      </button>
      {message && (
        <p role="status" className={cn('rounded-[10px] px-3.5 py-2.5 text-sm font-semibold sm:order-last sm:basis-full', message.tone === 'ok' ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
          {message.text}
        </p>
      )}
    </div>
  );
}

/** Annulation par le client : seulement tant que c'est encore possible (le serveur revérifie), avec remboursement automatique si payée en ligne. */
function CancelBox({ order, token, onDone }: { order: PublicOrder; token: string; onDone: () => Promise<void> | void }) {
  const { dict, tenant } = useSite();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; tone: 'ok' | 'danger' } | null>(null);
  const paid = order.paymentStatus === 'paid';

  if (!order.canCancel && !result) return null;

  const confirm = async () => {
    setBusy(true);
    try {
      const res = await cancelMyOrder(token);
      if (res.ok) {
        setResult({ text: res.refunded ? dict.order.cancelDoneRefund : dict.order.cancelDone, tone: 'ok' });
      } else {
        setResult({
          text: res.error === 'too_late' ? fmt(dict.order.cancelTooLate, { name: tenant.name }) : res.error === 'refund_failed' ? fmt(dict.order.cancelRefundFailed, { name: tenant.name }) : dict.order.cancelError,
          tone: 'danger',
        });
      }
    } catch {
      setResult({ text: dict.order.cancelError, tone: 'danger' });
    }
    setBusy(false);
    setAsking(false);
    await onDone();
  };

  return (
    <div className="mt-4 text-center" aria-live="polite">
      {result && (
        <p role="status" className={cn('rounded-[10px] px-3.5 py-2.5 text-sm font-semibold', result.tone === 'ok' ? 'bg-ok-soft text-ok' : 'bg-danger-soft text-danger')}>
          {result.text}
        </p>
      )}
      {order.canCancel && !result && (
        asking ? (
          <div className="mx-auto max-w-sm rounded-card border border-line bg-surface p-4">
            <p className="font-bold">{paid ? dict.order.cancelAskPaid : dict.order.cancelAsk}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy} onClick={() => void confirm()} className="h-11 flex-1 rounded-full bg-danger px-4 text-sm font-bold text-white disabled:opacity-50">
                {dict.order.cancelYes}
              </button>
              <button type="button" disabled={busy} onClick={() => setAsking(false)} className="h-11 flex-1 rounded-full border border-line px-4 text-sm font-bold hover:border-ink/30">
                {dict.order.cancelNo}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAsking(true)} className="rounded-full px-4 py-2 text-sm font-bold text-muted underline-offset-4 transition hover:text-danger hover:underline">
            {dict.order.cancelCta}
          </button>
        )
      )}
    </div>
  );
}

function OrderLines({ order }: { order: PublicOrder }) {
  const { dict, locale } = useSite();
  return (
    <section className="mt-4 rounded-card border border-line bg-surface p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="heading text-xl">{dict.order.items}</h2>
          <span className="rounded-full bg-ink/[0.07] px-3 py-1 text-xs font-bold text-muted">{dict.order.mode[order.diningMode]}</span>
        </div>
        <ul className="divide-y divide-line">
          {order.items.map((item, i) => (
            <li key={i} className="flex justify-between gap-3 py-3 text-[15px]">
              <div className="min-w-0">
                <p className="font-bold">
                  {item.quantity}× {loc(item.name, locale)}
                  {item.isMenu && <span className="ml-1.5 text-xs font-bold uppercase text-accent-ink">{dict.cart.menu}</span>}
                </p>
                {item.selections.length > 0 && (
                  <p className="mt-0.5 text-sm text-muted">
                    {item.selections.map((g) => g.options.map((o) => (o.qty > 1 ? `${o.qty}× ` : '') + loc(o.name, locale)).join(', ')).join(' · ')}
                  </p>
                )}
                {item.removed.length > 0 && (
                  <p className="mt-0.5 text-sm font-medium text-danger">
                    {item.removed.map((r) => fmt(dict.product.without, { name: loc(r, locale) })).join(' · ')}
                  </p>
                )}
                {item.note && <p className="mt-0.5 text-sm italic text-muted">« {item.note} »</p>}
              </div>
              <p className="shrink-0 font-semibold tabular-nums">{formatPrice(item.lineTotalCents, locale)}</p>
            </li>
          ))}
        </ul>
        {order.discountCents > 0 && (
          <div className="mt-2 space-y-1 border-t border-line pt-3 text-sm">
            <div className="flex justify-between text-muted"><span>{dict.checkout.subtotal}</span><span className="tabular-nums">{formatPrice(order.totalCents + order.discountCents, locale)}</span></div>
            <div className="flex justify-between font-semibold text-ok"><span>{dict.checkout.discount}{order.promoCode ? ` · ${order.promoCode}` : ''}</span><span className="tabular-nums">−{formatPrice(order.discountCents, locale)}</span></div>
          </div>
        )}
        <div className="mt-2 flex items-baseline justify-between border-t border-line pt-4">
          <span className="font-semibold text-muted">{dict.cart.total}</span>
          <span className="heading text-2xl tabular-nums">{formatPrice(order.totalCents, locale)}</span>
        </div>
      </section>
  );
}

/** Le trajet de la commande : l'assiette avance de « Reçue » à « En cuisine » puis « Prête ». */
function Journey({ status, item, stepIndex }: { status: string; item: PublicOrder['items'][number] | undefined; stepIndex: number }) {
  const { dict } = useSite();
  const positions = [10, 50, 90];
  const labels = [dict.order.stationReceived, dict.order.stationKitchen, dict.order.stationReady];
  const ready = stepIndex === 2;
  return (
    <div className="relative mx-auto mt-7 h-32 max-w-sm" role="img" aria-label={labels[stepIndex]}>
      <div className="absolute left-[10%] right-[10%] top-12 h-1.5 -translate-y-1/2 rounded-full bg-ink/10">
        <div className="h-full rounded-full bg-accent transition-[width] duration-[1200ms] ease-out" style={{ width: `${(stepIndex / 2) * 100}%` }} />
      </div>
      {positions.map((left, i) => (
        <div key={i} className="absolute top-12 -translate-x-1/2 -translate-y-1/2" style={{ left: `${left}%` }}>
          <span className={cn('block size-4 rounded-full border-[3px] transition-colors duration-700', i <= stepIndex ? 'border-accent bg-accent' : 'border-line bg-surface')} />
        </div>
      ))}
      {positions.map((left, i) => (
        <span key={i} className={cn('absolute top-[5.9rem] w-24 -translate-x-1/2 text-center text-xs font-bold transition-colors duration-700', i === stepIndex ? 'text-ink' : 'text-muted')} style={{ left: `${left}%` }}>
          {labels[i]}
        </span>
      ))}

      <div className="absolute top-12 -translate-x-1/2 -translate-y-1/2 transition-[left] duration-[1400ms]" style={{ left: `${positions[stepIndex]}%`, transitionTimingFunction: 'var(--ease-spring)' }}>
        {ready && (
          <>
            <span className="anim-wave absolute inset-0 rounded-full border-2 border-ok" />
            <span className="anim-wave absolute inset-0 rounded-full border-2 border-ok" style={{ animationDelay: '0.9s' }} />
          </>
        )}
        {status === 'preparing' && (
          <div className="pointer-events-none absolute -top-8 left-1/2 flex -translate-x-1/2 gap-2" aria-hidden>
            {[0, 0.8, 1.6].map((d) => (
              <span key={d} className="anim-steam block h-5 w-1.5 rounded-full bg-ink/25 blur-[1.5px]" style={{ animationDelay: `${d}s` }} />
            ))}
          </div>
        )}
        <div className={cn('relative size-[4.5rem]', ready ? 'anim-bob' : status === 'preparing' ? 'anim-bob' : '')}>
          {item ? (
            <ItemImage src={item.imageUrl} visual={item.visual} className="size-full rounded-full shadow-xl ring-4 ring-surface" art="bleed" />
          ) : (
            <span className="block size-full rounded-full bg-accent-soft ring-4 ring-surface" />
          )}
          {ready && (
            <>
              <Sparkle className="-right-3 -top-2" delay={0} />
              <Sparkle className="-left-4 top-1" delay={0.6} />
              <Sparkle className="-right-4 bottom-0" delay={1.1} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Sparkle({ className, delay }: { className: string; delay: number }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('anim-sparkle absolute size-5 text-ok', className)} style={{ animationDelay: `${delay}s` }} aria-hidden>
      <path d="M12 0 L14 10 L24 12 L14 14 L12 24 L10 14 L0 12 L10 10 Z" fill="currentColor" />
    </svg>
  );
}

/** Anneau de compte à rebours : le temps restant avant le retrait. */
function EtaRing({ from, to, timezone, dineIn }: { from: string; to: string; timezone: string; dineIn: boolean }) {
  const { dict, locale } = useSite();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  const start = Date.parse(from);
  const end = Date.parse(to);
  const total = Math.max(60_000, end - start);
  const left = Math.max(0, end - now);
  const progress = Math.min(1, Math.max(0, 1 - left / total));
  const minutes = Math.ceil(left / 60_000);
  const C = 2 * Math.PI * 44;
  return (
    <div className="mx-auto mt-6 flex w-fit items-center gap-4 rounded-card bg-bg px-5 py-3.5">
      <div className="relative size-16">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth="8" className="text-ink" />
          <circle
            cx="50" cy="50" r="44" fill="none" stroke="var(--c-accent)" strokeWidth="8" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - progress)} style={{ transition: 'stroke-dashoffset 1s var(--ease-out)' }}
          />
        </svg>
        <span className="absolute inset-0 grid place-items-center text-sm font-extrabold tabular-nums">
          {minutes <= 0 ? dict.order.soon : fmt(dict.order.minLeft, { n: minutes })}
        </span>
      </div>
      <p className="flex items-center gap-2 text-left text-[15px] font-bold">
        <Clock className="size-4 text-accent-ink" aria-hidden />
        {fmt(dineIn ? dict.order.pickupDineIn : dict.order.pickup, { time: formatClock(new Date(to), timezone, locale) })}
      </p>
    </div>
  );
}
