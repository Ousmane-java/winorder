'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BellRing, Check, ChefHat, Clock, Flame, History, LayoutDashboard, LifeBuoy, LogOut, PauseCircle, PlayCircle,
  ShoppingBag, Utensils, Volume2, VolumeX, Wallet, WifiOff, Undo2, X,
} from 'lucide-react';
import { signOut } from '@/app/actions/auth';
import { advanceOrder, cancelOrder, loadBoard, revertOrder, setOrderingPaused, setRushMinutes } from '@/app/actions/service';
import type { BoardOrder, BoardState, OrderStatus } from '@/lib/data/board';
import { loc } from '@/i18n/config';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';
import { cn, formatPrice } from '@/lib/utils';
import { PAUSE_REASONS } from '@/lib/pause-reasons';
import { Badge } from '@/components/ui/field';
import { Sheet } from '@/components/ui/sheet';

type Step = 'pay' | 'ready' | 'complete';
type Connection = 'live' | 'polling' | 'offline';

const STEP_FOR: Partial<Record<OrderStatus, Step>> = {
  awaiting_payment: 'pay',
  preparing: 'ready',
  ready: 'complete',
};
const NEXT_STATUS: Record<Step, OrderStatus> = { pay: 'preparing', ready: 'ready', complete: 'completed' };
const PREV_STEP_LABEL: Record<Step, string> = { pay: 'payée', ready: 'prête', complete: 'remise' };

function minutesSince(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

export function ServiceBoard({
  slug,
  tenantId,
  tenantName,
  role,
  initial,
  supportUnread = 0,
}: {
  slug: string;
  tenantId: string;
  tenantName: string;
  role: 'operator' | 'manager' | 'staff';
  initial: BoardState;
  supportUnread?: number;
}) {
  const [board, setBoard] = useState<BoardState>(initial);
  const [started, setStarted] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [connection, setConnection] = useState<Connection>('polling');
  const [now, setNow] = useState(() => Date.parse(initial.serverTime));
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);

  const seen = useRef(new Set(initial.orders.map((o) => o.id)));
  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(soundOn);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  const ding = useCallback((kind: 'new' | 'test') => {
    const ctx = audio.current;
    if (!ctx || !soundRef.current) return;
    const tones = kind === 'new' ? [784, 1047, 1319] : [880];
    tones.forEach((freq, i) => {
      const t = ctx.currentTime + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }, []);

  const refresh = useCallback(async () => {
    // une réponse plus ancienne qui arrive après une plus récente est ignorée
    const seq = ++requestSeq.current;
    let next: BoardState | null = null;
    try {
      next = await loadBoard(slug);
    } catch {
      next = null;
    }
    if (seq !== requestSeq.current) return;
    if (!next) {
      setConnection('offline');
      return;
    }
    setConnection((c) => (c === 'offline' ? 'polling' : c));
    setBoard(next);
    setNow(Date.parse(next.serverTime));
    const incoming = next.orders.filter((o) => !seen.current.has(o.id));
    if (incoming.length > 0) {
      incoming.forEach((o) => seen.current.add(o.id));
      setFresh((prev) => new Set([...prev, ...incoming.map((o) => o.id)]));
      ding('new');
      navigator.vibrate?.(200);
      setTimeout(() => setFresh((prev) => new Set([...prev].filter((id) => !incoming.some((o) => o.id === id)))), 8000);
    }
  }, [slug, ding]);

  const warn = useCallback((text: string) => {
    setAlert(text);
    if (alertTimer.current) clearTimeout(alertTimer.current);
    alertTimer.current = setTimeout(() => setAlert(null), 8000);
  }, []);

  // temps réel + sécurité : actualisation régulière même si la connexion directe tombe
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    const channel = supabase
      .channel(`orders:${tenantId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `tenant_id=eq.${tenantId}` }, () => {
        void refresh();
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setConnection('live');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setConnection('polling');
      });
    const poll = setInterval(() => void refresh(), 10_000);
    const tick = setInterval(() => setNow(Date.now()), 20_000);
    return () => {
      void supabase.removeChannel(channel);
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [tenantId, refresh]);

  // écran allumé tant que le service est démarré
  useEffect(() => {
    if (!started) return;
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        lock = (await navigator.wakeLock?.request('screen')) ?? null;
      } catch {
        /* non supporté : la tablette doit être réglée pour ne jamais s'éteindre */
      }
    };
    void request();
    const onVisible = () => document.visibilityState === 'visible' && void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, [started]);

  const toCollect = board.orders.filter((o) => o.status === 'awaiting_payment');
  useEffect(() => {
    document.title = toCollect.length > 0 ? `(${toCollect.length}) À encaisser · ${tenantName}` : `Service · ${tenantName}`;
  }, [toCollect.length, tenantName]);

  const start = () => {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audio.current = new Ctor();
    void audio.current.resume();
    setStarted(true);
    ding('test');
  };

  const showUndo = (text: string, run: () => void) => {
    setUndo({ text, run });
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), 7000);
  };

  const act = async (order: BoardOrder, step: Step) => {
    // mise à jour immédiate à l'écran, puis confirmation par le serveur
    setBoard((b) => ({ ...b, orders: b.orders.map((o) => (o.id === order.id ? { ...o, status: NEXT_STATUS[step] } : o)) }));
    let res: Awaited<ReturnType<typeof advanceOrder>>;
    try {
      res = await advanceOrder(slug, order.id, step);
    } catch {
      warn('Connexion perdue : l’action n’a pas été enregistrée. Réessaie dans un instant.');
      await refresh();
      return;
    }
    if (!res.ok) {
      if (res.error !== 'stale') warn('Action refusée.');
      await refresh();
      return;
    }
    showUndo(`#${order.number} ${order.customerName} · ${PREV_STEP_LABEL[step]}`, async () => {
      setUndo(null);
      try {
        await revertOrder(slug, order.id, step);
      } catch {
        warn('Connexion perdue : annulation non enregistrée.');
      }
      await refresh();
    });
    await refresh();
  };

  const cancel = async (order: BoardOrder) => {
    setBoard((b) => ({ ...b, orders: b.orders.filter((o) => o.id !== order.id) }));
    try {
      const res = await cancelOrder(slug, order.id);
      if (!res.ok) {
        warn(
          res.error === 'refund_failed'
            ? `Remboursement impossible pour #${order.number} : la commande n’est PAS annulée. Rembourse depuis Stripe ou réessaie.`
            : res.error === 'forbidden'
              ? 'Seul un gérant peut annuler une commande déjà payée.'
              : 'Cette commande a déjà changé.',
        );
      }
    } catch {
      warn('Connexion perdue : annulation non enregistrée.');
    }
    await refresh();
  };

  const reopen = async (order: BoardOrder) => {
    try {
      await revertOrder(slug, order.id, 'complete');
    } catch {
      warn('Connexion perdue : action non enregistrée.');
    }
    await refresh();
  };

  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseKey, setPauseKey] = useState<string>(PAUSE_REASONS[0].key);
  const [pauseText, setPauseText] = useState('');

  /** Mettre en pause demande la raison (le client la voit dès son arrivée) ; reprendre est immédiat. */
  const togglePause = async (reason?: { fr: string; en?: string }) => {
    const willPause = board.ordering.enabled;
    setBoard((b) => ({ ...b, ordering: { ...b.ordering, enabled: !willPause } }));
    try {
      await setOrderingPaused(slug, willPause, reason);
    } catch {
      warn('Connexion perdue : la pause n’a pas été enregistrée.');
    }
    await refresh();
  };

  const rush = async (minutes: number) => {
    setBoard((b) => ({ ...b, ordering: { ...b.ordering, rushMinutes: minutes } }));
    try {
      await setRushMinutes(slug, minutes);
    } catch {
      warn('Connexion perdue : le coup de feu n’a pas été enregistré.');
    }
    await refresh();
  };

  const columns: { key: OrderStatus; title: string; icon: React.ReactNode; tone: string; empty: string }[] = [
    { key: 'awaiting_payment', title: 'À encaisser', icon: <Wallet className="size-5" />, tone: 'text-warn', empty: 'Rien à encaisser' },
    { key: 'preparing', title: 'En préparation', icon: <ChefHat className="size-5" />, tone: 'text-accent', empty: 'Cuisine libre' },
    { key: 'ready', title: 'Prêtes', icon: <BellRing className="size-5" />, tone: 'text-ok', empty: 'Aucune commande prête' },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      {!started && <StartGate name={tenantName} onStart={start} />}

      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="mr-auto min-w-0">
            <h1 className="truncate text-lg font-extrabold leading-tight">{tenantName}</h1>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <span
                className={cn('size-2 rounded-full', connection === 'live' ? 'bg-ok' : connection === 'polling' ? 'bg-warn' : 'bg-danger')}
                aria-hidden
              />
              {connection === 'live' ? 'En direct' : connection === 'polling' ? 'Actualisation toutes les 10 s' : 'Hors ligne'}
              {connection === 'offline' && <WifiOff className="size-3" aria-hidden />}
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-full border border-line bg-bg p-1" role="group" aria-label="Coup de feu">
            <Flame className="ml-2 size-4 text-warn" aria-hidden />
            {[0, 5, 10, 15].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => rush(m)}
                aria-pressed={board.ordering.rushMinutes === m}
                className={cn(
                  'h-9 rounded-full px-3 text-sm font-bold transition',
                  board.ordering.rushMinutes === m ? 'bg-warn text-white' : 'text-muted hover:text-ink',
                )}
              >
                {m === 0 ? 'Normal' : `+${m} min`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => (board.ordering.enabled ? setPauseOpen(true) : void togglePause())}
            className={cn(
              'inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-bold transition',
              board.ordering.enabled ? 'border border-line bg-bg text-ink hover:border-ink/30' : 'bg-warn text-white',
            )}
          >
            {board.ordering.enabled ? <PauseCircle className="size-5" aria-hidden /> : <PlayCircle className="size-5" aria-hidden />}
            {board.ordering.enabled ? 'Mettre en pause' : 'Reprendre les commandes'}
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setSoundOn((v) => !v);
              }}
              aria-label={soundOn ? 'Couper le son' : 'Activer le son'}
              className="grid size-11 place-items-center rounded-full border border-line bg-bg text-ink transition hover:border-ink/30"
            >
              {soundOn ? <Volume2 className="size-5" aria-hidden /> : <VolumeX className="size-5 text-danger" aria-hidden />}
            </button>
            <Link
              href={`/support/${slug}`}
              aria-label="Aide et support Winorder"
              className="relative inline-flex h-11 items-center gap-2 rounded-full border border-line bg-bg px-4 text-sm font-bold transition hover:border-ink/30"
            >
              <LifeBuoy className="size-4" aria-hidden />
              <span className="hidden sm:inline">Aide</span>
              {supportUnread > 0 && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-extrabold leading-5 text-white">{supportUnread}</span>}
            </Link>
            {role !== 'staff' && (
              <Link
                href={`/admin/${slug}`}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-bg px-4 text-sm font-bold transition hover:border-ink/30"
              >
                <LayoutDashboard className="size-4" aria-hidden />
                <span className="hidden sm:inline">Tableau de bord</span>
              </Link>
            )}
            <form action={signOut}>
              <button
                type="submit"
                aria-label="Se déconnecter"
                className="grid size-11 place-items-center rounded-full border border-line bg-bg text-muted transition hover:border-ink/30 hover:text-ink"
              >
                <LogOut className="size-5" aria-hidden />
              </button>
            </form>
          </div>
        </div>
        {!board.ordering.enabled && (
          <p className="bg-warn-soft px-4 py-2 text-center text-sm font-bold text-warn">
            Les commandes en ligne sont en pause : les clients le voient dès leur arrivée sur ton site, avec la raison, et ne peuvent rien ajouter au panier.
          </p>
        )}
      </header>

      <main className="grid flex-1 gap-4 p-4 pb-28 lg:grid-cols-3">
        {columns.map((col) => {
          const orders = board.orders.filter((o) => o.status === col.key);
          return (
            <section key={col.key} aria-label={col.title} className="min-w-0">
              <h2 className={cn('mb-3 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide', col.tone)}>
                {col.icon}
                {col.title}
                <span className="ml-1 rounded-full bg-ink/[0.08] px-2 py-0.5 text-xs text-ink tabular-nums">{orders.length}</span>
              </h2>
              <div className="space-y-3">
                {orders.length === 0 && (
                  <p className="rounded-card border border-dashed border-line px-4 py-8 text-center text-sm font-medium text-muted">{col.empty}</p>
                )}
                {orders.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    now={now}
                    isNew={fresh.has(order.id)}
                    canCancelPaid={role !== 'staff'}
                    onStep={(step) => act(order, step)}
                    onCancel={() => cancel(order)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </main>

      <Sheet open={pauseOpen} onClose={() => setPauseOpen(false)} label="Mettre les commandes en pause" closeLabel="Fermer">
        <div className="space-y-4 px-5 pb-6 pt-6 pr-16 md:px-7">
          <div>
            <h2 className="text-2xl font-extrabold leading-tight">Mettre les commandes en pause</h2>
            <p className="mt-1 text-sm text-muted">Tes clients le voient tout de suite en arrivant sur ton site, avec la raison. Ils ne pourront rien ajouter au panier.</p>
          </div>
          <div role="radiogroup" aria-label="Raison de la pause" className="space-y-2">
            {PAUSE_REASONS.map((r) => (
              <button key={r.key} type="button" role="radio" aria-checked={pauseKey === r.key} onClick={() => setPauseKey(r.key)} className={cn('w-full rounded-card border-2 px-4 py-3 text-left text-[15px] font-semibold transition', pauseKey === r.key ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-ink/30')}>
                {r.fr}
              </button>
            ))}
            <button type="button" role="radio" aria-checked={pauseKey === 'custom'} onClick={() => setPauseKey('custom')} className={cn('w-full rounded-card border-2 px-4 py-3 text-left text-[15px] font-semibold transition', pauseKey === 'custom' ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-ink/30')}>
              Écrire mon propre message
            </button>
            {pauseKey === 'custom' && (
              <textarea value={pauseText} onChange={(e) => setPauseText(e.target.value)} maxLength={200} rows={2} autoFocus placeholder="Ex. Plus de pain, retour à 19 h." className="w-full resize-none rounded-card border-2 border-line bg-surface px-4 py-3 text-[15px] focus:border-accent focus:outline-none" />
            )}
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={() => setPauseOpen(false)} className="h-12 flex-1 rounded-full border border-line font-bold hover:border-ink/30">Annuler</button>
            <button
              type="button"
              disabled={pauseKey === 'custom' && pauseText.trim().length === 0}
              onClick={() => {
                const preset = PAUSE_REASONS.find((r) => r.key === pauseKey);
                const reason = preset ? { fr: preset.fr, en: preset.en } : { fr: pauseText.trim() };
                setPauseOpen(false);
                void togglePause(reason);
              }}
              className="h-12 flex-1 rounded-full bg-warn font-bold text-white disabled:opacity-40"
            >
              Mettre en pause
            </button>
          </div>
        </div>
      </Sheet>

      <div className="fixed inset-x-0 bottom-0 z-30">
        {alert && (
          <div role="alert" className="anim-sheet mx-auto mb-3 flex w-fit max-w-[92vw] items-center gap-3 rounded-2xl bg-danger px-5 py-3 text-sm font-bold text-white shadow-xl">
            <span>{alert}</span>
            <button type="button" onClick={() => setAlert(null)} className="rounded-full bg-white/20 px-3 py-1 text-xs font-extrabold">OK</button>
          </div>
        )}
        {undo && (
          <div className="anim-sheet mx-auto mb-3 flex w-fit max-w-[92vw] items-center gap-3 rounded-full bg-ink py-2 pl-5 pr-2 text-bg shadow-xl">
            <span className="truncate text-sm font-semibold">{undo.text}</span>
            <button
              type="button"
              onClick={undo.run}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-bg/15 px-4 text-sm font-bold transition hover:bg-bg/25"
            >
              <Undo2 className="size-4" aria-hidden />
              Annuler
            </button>
          </div>
        )}
        <div className="border-t border-line bg-surface/95 backdrop-blur">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-expanded={showHistory}
            className="mx-auto flex w-full max-w-3xl items-center justify-center gap-2 px-4 py-3 text-sm font-bold text-muted transition hover:text-ink"
          >
            <History className="size-4" aria-hidden />
            Dernières commandes terminées ({board.recent.length})
          </button>
          {showHistory && (
            <ul className="mx-auto max-h-64 max-w-3xl divide-y divide-line overflow-y-auto px-4 pb-3">
              {board.recent.length === 0 && <li className="py-3 text-center text-sm text-muted">Rien pour l’instant.</li>}
              {board.recent.map((o) => (
                <li key={o.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="font-extrabold tabular-nums">#{o.number}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{o.customerName}</span>
                  <Badge tone={o.status === 'completed' ? 'ok' : 'danger'}>
                    {o.status === 'completed' ? 'Remise' : o.status === 'cancelled' ? 'Annulée' : 'Expirée'}
                  </Badge>
                  <span className="tabular-nums text-muted">{formatPrice(o.totalCents)}</span>
                  {o.status === 'completed' && (
                    <button type="button" onClick={() => reopen(o)} className="rounded-full px-3 py-1.5 font-bold text-accent hover:bg-accent-soft">
                      Rouvrir
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function StartGate({ name, onStart }: { name: string; onStart: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/90 p-6 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-[24px] bg-surface p-7 text-center shadow-2xl">
        <span className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-accent-soft text-accent">
          <BellRing className="size-7" aria-hidden />
        </span>
        <h2 className="text-2xl font-extrabold tracking-tight">{name}</h2>
        <p className="mt-2 text-[15px] leading-snug text-muted">
          Démarre le service pour recevoir les commandes avec un signal sonore et garder l’écran allumé.
        </p>
        <button
          type="button"
          onClick={onStart}
          className="mt-6 h-14 w-full rounded-btn bg-accent text-lg font-extrabold text-accent-fg shadow-sm transition active:scale-[0.98]"
        >
          Démarrer le service
        </button>
      </div>
    </div>
  );
}

function OrderCard({
  order, now, isNew, canCancelPaid, onStep, onCancel,
}: {
  order: BoardOrder;
  now: number;
  isNew: boolean;
  canCancelPaid: boolean;
  onStep: (step: Step) => void;
  onCancel: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const step = STEP_FOR[order.status];
  const age = minutesSince(order.createdAt, now);
  const late = order.status === 'preparing' && order.estimatedReadyAt && now > new Date(order.estimatedReadyAt).getTime() + 2 * 60_000;
  const paid = order.status !== 'awaiting_payment';
  const canCancel = order.status === 'awaiting_payment' || canCancelPaid;

  const action = {
    awaiting_payment: { label: 'Payé', hint: formatPrice(order.totalCents), cls: 'bg-warn text-white', icon: <Wallet className="size-6" aria-hidden /> },
    preparing: { label: 'Prêt', hint: '', cls: 'bg-accent text-accent-fg', icon: <Check className="size-6" strokeWidth={3} aria-hidden /> },
    ready: { label: 'Remis', hint: '', cls: 'bg-ok text-white', icon: <Check className="size-6" strokeWidth={3} aria-hidden /> },
  }[order.status as 'awaiting_payment' | 'preparing' | 'ready'];

  return (
    <article
      className={cn(
        'overflow-hidden rounded-card border-2 bg-surface shadow-sm transition',
        order.status === 'awaiting_payment' && 'border-warn/60',
        order.status === 'preparing' && (late ? 'border-danger' : 'border-accent/50'),
        order.status === 'ready' && 'border-ok/60',
        isNew && 'anim-pulse ring-4 ring-accent/30',
      )}
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div className="min-w-0">
          <p className="text-sm font-bold text-muted">
            <span className="tabular-nums">#{order.number}</span>
            {' · '}
            {order.diningMode === 'dine_in' ? (
              <span className="inline-flex items-center gap-1"><Utensils className="size-3.5" aria-hidden />Sur place</span>
            ) : (
              <span className="inline-flex items-center gap-1"><ShoppingBag className="size-3.5" aria-hidden />À emporter</span>
            )}
          </p>
          <h3 className="mt-0.5 truncate text-3xl font-extrabold leading-tight tracking-tight">{order.customerName}</h3>
          {order.discountCents > 0 && (
            <p className="mt-0.5 text-sm font-bold text-ok">
              Code {order.promoCode} · −{formatPrice(order.discountCents)}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {order.status === 'awaiting_payment' ? (
            <Badge tone="warn" className="text-sm uppercase tracking-wide">À encaisser</Badge>
          ) : order.paymentMethod === 'online' ? (
            <Badge tone="ok" className="text-sm uppercase tracking-wide">Payé en ligne</Badge>
          ) : (
            <Badge tone={order.status === 'ready' ? 'ok' : 'accent'} className="text-sm uppercase tracking-wide">
              {order.status === 'ready' ? 'Prête' : 'Payé'}
            </Badge>
          )}
          <span className={cn('inline-flex items-center gap-1 text-xs font-bold tabular-nums', late ? 'text-danger' : 'text-muted')}>
            <Clock className="size-3.5" aria-hidden />
            {age < 1 ? 'à l’instant' : `${age} min`}
          </span>
        </div>
      </div>

      <ul className="mt-3 space-y-2 px-4 pb-3">
        {order.items.map((item, i) => (
          <li key={i} className="text-[15px] leading-snug">
            <p className="font-extrabold">
              {item.quantity}× {loc(item.name, 'fr')}
              {item.isMenu && <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-xs font-extrabold uppercase text-accent">Menu</span>}
            </p>
            {item.selections.length > 0 && (
              <p className="text-sm text-ink/75">
                {item.selections.map((g) => g.options.map((o) => (o.qty > 1 ? `${o.qty}× ` : '') + loc(o.name, 'fr')).join(', ')).join(' · ')}
              </p>
            )}
            {item.removed.length > 0 && (
              <p className="text-sm font-bold text-danger">{item.removed.map((r) => `SANS ${loc(r, 'fr').toUpperCase()}`).join(' · ')}</p>
            )}
            {item.note && <p className="text-sm font-semibold italic text-warn">« {item.note} »</p>}
          </li>
        ))}
        {order.note && (
          <li className="rounded-[10px] bg-warn-soft px-3 py-2 text-sm font-bold text-warn">« {order.note} »</li>
        )}
      </ul>

      <div className="space-y-2 border-t border-line bg-bg/60 p-3">
        {step && action && (
          <button
            type="button"
            onClick={() => onStep(step)}
            className={cn(
              'flex h-16 w-full items-center justify-center gap-3 rounded-btn text-2xl font-extrabold shadow-sm transition active:scale-[0.98]',
              action.cls,
            )}
          >
            {action.icon}
            {action.label}
            {action.hint && <span className="text-lg font-bold opacity-90">· {action.hint}</span>}
          </button>
        )}
        {canCancel && (
          <div className="flex items-center justify-between px-1">
            <span className="text-sm font-semibold tabular-nums text-muted">{!paid ? 'Non réglée' : formatPrice(order.totalCents)}</span>
            {confirming ? (
              <span className="flex items-center gap-2">
                <button type="button" onClick={onCancel} className="rounded-full bg-danger px-3.5 py-1.5 text-sm font-bold text-white">
                  {paid ? 'Annuler et rembourser' : 'Oui, annuler'}
                </button>
                <button type="button" onClick={() => setConfirming(false)} aria-label="Non" className="grid size-8 place-items-center rounded-full hover:bg-ink/[0.07]">
                  <X className="size-4" aria-hidden />
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className="rounded-full px-3 py-1.5 text-sm font-bold text-muted transition hover:bg-danger-soft hover:text-danger">
                Annuler la commande
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
