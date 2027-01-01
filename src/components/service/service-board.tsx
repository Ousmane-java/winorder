'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BellRing, Check, ChefHat, Clock, Flame, History, LayoutDashboard, LifeBuoy, LogOut, PauseCircle, PlayCircle,
  ShoppingBag, Utensils, Volume2, VolumeX, Wallet, WifiOff, Undo2, X, CalendarClock, Moon, Sun, MonitorOff, Phone,
} from 'lucide-react';
import { signOut } from '@/app/actions/auth';
import { advanceOrder, cancelOrder, loadBoard, revertOrder, setOrderingPaused, setRushMinutes } from '@/app/actions/service';
import type { BoardOrder, BoardState, OrderStatus } from '@/lib/data/board';
import { loc } from '@/i18n/config';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';
import { cn, formatPrice } from '@/lib/utils';
import { PAUSE_REASONS } from '@/lib/pause-reasons';
import { isUpcoming } from '@/lib/schedule';
import { formatClock, formatWhen } from '@/lib/service';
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
const PREV_STEP_LABEL: Record<Step, string> = { pay: 'encaissée', ready: 'prête', complete: 'remise' };

function minutesSince(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

type Tone = 'normal' | 'orange' | 'red';

/**
 * Chronomètre d'une commande : depuis combien de temps le client attend (ou, pour une commande pour plus tard,
 * de combien elle est en retard sur l'heure demandée), et la couleur d'alerte réglée par le gérant.
 */
function waitInfo(order: BoardOrder, now: number, orange: number, red: number): { tone: Tone; label: string } {
  const scheduled = order.scheduledFor ? Date.parse(order.scheduledFor) : null;
  if (scheduled !== null && scheduled > now) {
    const left = Math.ceil((scheduled - now) / 60_000);
    // commande du lendemain : « dans 11 h » se lit mieux que « dans 660 min »
    return { tone: 'normal', label: left < 120 ? `dans ${left} min` : `dans ${Math.round(left / 60)} h` };
  }
  const minutes = scheduled !== null ? Math.floor((now - scheduled) / 60_000) : minutesSince(order.createdAt, now);
  const tone: Tone = minutes >= red ? 'red' : minutes >= orange ? 'orange' : 'normal';
  const label = scheduled !== null ? (minutes < 1 ? 'à l’heure' : `${minutes} min de retard`) : minutes < 1 ? 'à l’instant' : `${minutes} min`;
  return { tone, label };
}

/** Mode sombre de la cuisine : mêmes couleurs de base, fond sombre et texte clair, lisibles de loin. */
const DARK_VARS = {
  '--c-bg': '#0E1116',
  '--c-surface': '#171B22',
  '--c-text': '#F2F4F7',
  '--c-muted': '#9AA4B2',
  '--c-line': '#2A313B',
  '--c-accent': '#7AA7FF',
  '--c-accent-text': '#0B1220',
  '--c-accent-soft': '#7AA7FF26',
} as React.CSSProperties;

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
  // sur téléphone et petite tablette : une seule colonne à la fois
  const [tab, setTab] = useState<OrderStatus>('awaiting_payment');
  const [alert, setAlert] = useState<string | null>(null);
  // nouvelles commandes pas encore prises en compte : l'alarme sonne tant qu'il en reste (toucher une carte ou « Couper l'alarme »)
  const [unacked, setUnacked] = useState<Set<string>>(new Set());
  const [dark, setDark] = useState(false);
  const [wake, setWake] = useState<'on' | 'off' | 'unsupported'>('off');
  const [lastOk, setLastOk] = useState(() => Date.parse(initial.serverTime));

  const seen = useRef(new Set(initial.orders.map((o) => o.id)));
  // commandes déjà signalées à l'équipe (nouvelles, ou « à venir » arrivées à leur heure de préparation)
  const announced = useRef(new Set(initial.orders.map((o) => o.id)));
  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(soundOn);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeq = useRef(0);
  const startedRef = useRef(false);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  const ding = useCallback((kind: 'new' | 'test' | 'offline') => {
    const ctx = audio.current;
    if (!ctx || !soundRef.current) return;
    const tones = kind === 'new' ? [784, 1047, 1319] : kind === 'offline' ? [440, 330, 440, 330] : [880];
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
      next = await loadBoard(slug, startedRef.current);
    } catch {
      next = null;
    }
    if (seq !== requestSeq.current) return;
    if (!next) {
      setConnection('offline');
      return;
    }
    setConnection((c) => (c === 'offline' ? 'polling' : c));
    setLastOk(Date.now());
    setBoard(next);
    setNow(Date.parse(next.serverTime));
    const incoming = next.orders.filter((o) => !seen.current.has(o.id));
    if (incoming.length > 0) {
      incoming.forEach((o) => seen.current.add(o.id));
      setFresh((prev) => new Set([...prev, ...incoming.map((o) => o.id)]));
      // une commande « à venir » est signalée d'un seul bip ; l'alarme répétée ne vise que ce qui est À FAIRE maintenant
      const actionable = incoming.filter((o) => (o.status === 'awaiting_payment' || o.status === 'preparing') && !isUpcoming(o.scheduledFor, Date.now(), next.ordering.releaseMinutes));
      actionable.forEach((o) => announced.current.add(o.id));
      if (actionable.length > 0) setUnacked((prev) => new Set([...prev, ...actionable.map((o) => o.id)]));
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
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    void (async () => {
      // la base ne diffuse une commande qu'à une équipe identifiée : on transmet la session AVANT de s'abonner,
      // sinon l'abonnement réussit mais ne reçoit rien (et seule l'actualisation de secours fonctionne)
      const { data } = await supabase.auth.getSession();
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      if (cancelled) return;
      channel = supabase
        .channel(`orders:${tenantId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `tenant_id=eq.${tenantId}` }, () => {
          void refresh();
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') setConnection('live');
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setConnection('polling');
        });
    })();
    const poll = setInterval(() => void refresh(), 10_000);
    const tick = setInterval(() => setNow(Date.now()), 20_000);
    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [tenantId, refresh]);

  // écran allumé tant que le service est démarré (si l'appareil ne sait pas le faire, on le dit clairement)
  useEffect(() => {
    if (!started) return;
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      if (!('wakeLock' in navigator)) {
        setWake('unsupported');
        return;
      }
      try {
        lock = await navigator.wakeLock.request('screen');
        setWake('on');
        lock.addEventListener('release', () => setWake('off'));
      } catch {
        setWake('off');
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

  // thème de la cuisine (clair / sombre) mémorisé sur la tablette
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture unique du choix mémorisé
      setDark(window.localStorage.getItem('winorder:service-theme') === 'dark');
    } catch {
      /* ignoré */
    }
  }, []);
  const toggleDark = () =>
    setDark((d) => {
      try {
        window.localStorage.setItem('winorder:service-theme', d ? 'light' : 'dark');
      } catch {
        /* ignoré */
      }
      return !d;
    });

  // coupure : après 20 s (un simple à-coup ne compte pas), la tablette sonne elle-même jusqu’au retour de la connexion
  useEffect(() => {
    if (!started || connection !== 'offline') return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const warnSound = () => {
      ding('offline');
      navigator.vibrate?.([300, 150, 300]);
    };
    const first = setTimeout(() => {
      warnSound();
      timer = setInterval(warnSound, 15_000);
    }, 20_000);
    return () => {
      clearTimeout(first);
      if (timer) clearInterval(timer);
    };
  }, [started, connection, ding]);

  // le Wi-Fi tombe : on l’affiche tout de suite
  useEffect(() => {
    const offline = () => setConnection('offline');
    window.addEventListener('offline', offline);
    return () => window.removeEventListener('offline', offline);
  }, []);

  // dès que le réseau revient, on actualise tout de suite (sans attendre les 10 secondes)
  useEffect(() => {
    const online = () => void refresh();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [refresh]);

  const toCollect = board.orders.filter((o) => o.status === 'awaiting_payment');
  useEffect(() => {
    document.title = toCollect.length > 0 ? `(${toCollect.length}) À encaisser · ${tenantName}` : `Service · ${tenantName}`;
  }, [toCollect.length, tenantName]);

  // une commande « à venir » arrive à son heure de préparation : elle rejoint les commandes à faire et l'équipe est prévenue
  useEffect(() => {
    const due = board.orders.filter(
      (o) => (o.status === 'awaiting_payment' || o.status === 'preparing') && !announced.current.has(o.id) && !isUpcoming(o.scheduledFor, now, board.ordering.releaseMinutes),
    );
    if (due.length === 0) return;
    due.forEach((o) => announced.current.add(o.id));
    setUnacked((prev) => new Set([...prev, ...due.map((o) => o.id)]));
    ding('new');
  }, [board, now, ding]);

  // l'alarme se répète toutes les 7 secondes tant qu'une commande n'a pas été prise en compte
  // une commande terminée ou annulée ne fait plus sonner l'alarme : on ne compte que celles encore à l'écran
  const pendingCount = board.orders.filter((o) => unacked.has(o.id)).length;
  const alarmOn = started && soundOn && pendingCount > 0;
  useEffect(() => {
    if (!alarmOn) return;
    const timer = setInterval(() => {
      ding('new');
      navigator.vibrate?.(150);
    }, 7000);
    return () => clearInterval(timer);
  }, [alarmOn, ding]);

  const ack = (id?: string) =>
    setUnacked((prev) => {
      if (prev.size === 0) return prev;
      if (!id) return new Set();
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });

  const start = () => {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audio.current = new Ctor();
    void audio.current.resume();
    setStarted(true);
    startedRef.current = true;
    ding('test');
    void refresh();
  };

  const showUndo = (text: string, run: () => void) => {
    setUndo({ text, run });
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), 7000);
  };

  const act = async (order: BoardOrder, step: Step) => {
    ack(order.id);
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

  // commandes pour plus tard encore loin de leur heure : section « À venir » ; les autres sont dans les colonnes
  const isFar = (o: BoardOrder) => (o.status === 'awaiting_payment' || o.status === 'preparing') && isUpcoming(o.scheduledFor, now, board.ordering.releaseMinutes);
  const upcoming = board.orders.filter(isFar).sort((a, b) => Date.parse(a.scheduledFor!) - Date.parse(b.scheduledFor!));
  const activeOrders = board.orders.filter((o) => !isFar(o));

  const columns: { key: OrderStatus; title: string; icon: React.ReactNode; tone: string; empty: string }[] = [
    { key: 'awaiting_payment', title: 'À encaisser', icon: <Wallet className="size-5" />, tone: 'text-warn', empty: 'Rien à encaisser' },
    { key: 'preparing', title: 'En préparation', icon: <ChefHat className="size-5" />, tone: 'text-accent', empty: 'Cuisine libre' },
    { key: 'ready', title: 'Prêtes', icon: <BellRing className="size-5" />, tone: 'text-ok', empty: 'Aucune commande prête' },
  ];

  return (
    <div style={dark ? DARK_VARS : undefined} className="flex min-h-dvh flex-col bg-bg text-ink">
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

          <div className="flex max-w-full items-center gap-1 overflow-x-auto whitespace-nowrap rounded-full border border-line bg-bg p-1" role="group" aria-label="Coup de feu">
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
              'inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-bold transition',
              board.ordering.enabled ? 'border border-line bg-bg text-ink hover:border-ink/30' : 'bg-warn text-white',
            )}
          >
            {board.ordering.enabled ? <PauseCircle className="size-5" aria-hidden /> : <PlayCircle className="size-5" aria-hidden />}
            {board.ordering.enabled ? (
              <>
                <span className="sm:hidden">Pause</span>
                <span className="hidden sm:inline">Mettre en pause</span>
              </>
            ) : (
              'Reprendre les commandes'
            )}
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
            <button
              type="button"
              onClick={toggleDark}
              aria-label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'}
              aria-pressed={dark}
              className="grid size-11 place-items-center rounded-full border border-line bg-bg text-ink transition hover:border-ink/30"
            >
              {dark ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
            </button>
            {role !== 'operator' && (
              <Link
                href={`/support/${slug}`}
                aria-label="Aide et support Winorder"
                className="relative inline-flex h-11 items-center gap-2 rounded-full border border-line bg-bg px-4 text-sm font-bold transition hover:border-ink/30"
              >
                <LifeBuoy className="size-4" aria-hidden />
                <span className="hidden sm:inline">Aide</span>
                {supportUnread > 0 && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-extrabold leading-5 text-white">{supportUnread}</span>}
              </Link>
            )}
            {role !== 'staff' && (
              <Link
                href={`/admin/${slug}`}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-bg px-4 text-sm font-bold transition hover:border-ink/30"
              >
                <LayoutDashboard className="size-4" aria-hidden />
                <span className="hidden sm:inline">{role === 'operator' ? 'Retour' : 'Tableau de bord'}</span>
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

      {connection === 'offline' && (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-danger px-4 py-3 text-center text-base font-extrabold text-white">
          <WifiOff className="size-5" aria-hidden />
          {typeof navigator !== 'undefined' && !navigator.onLine ? (
            <span>Plus d’internet : les commandes n’arrivent plus. Vérifie le Wi-Fi ou partage la connexion d’un téléphone.</span>
          ) : (
            <>
              <span>Connexion à Winorder perdue : les commandes n’arrivent plus.</span>
              <button type="button" onClick={() => window.location.reload()} className="h-11 rounded-full bg-white px-5 text-sm font-extrabold text-danger">
                Recharger la page
              </button>
            </>
          )}
          <span className="text-sm font-bold opacity-90">dernière mise à jour à {formatClock(new Date(lastOk), board.timezone, 'fr')}</span>
        </div>
      )}
      {wake === 'unsupported' && started && (
        <p className="flex items-center justify-center gap-2 bg-warn-soft px-4 py-2 text-center text-sm font-bold text-warn">
          <MonitorOff className="size-4 shrink-0" aria-hidden />
          Cet appareil ne peut pas garder l’écran allumé tout seul : règle la veille sur « jamais » dans les réglages de la tablette.
        </p>
      )}
      {pendingCount > 0 && (
        <button
          type="button"
          onClick={() => ack()}
          className="anim-pulse flex w-full items-center justify-center gap-3 bg-accent px-4 py-4 text-center text-xl font-extrabold text-accent-fg"
        >
          <BellRing className="size-6" aria-hidden />
          {pendingCount} nouvelle{pendingCount > 1 ? 's' : ''} commande{pendingCount > 1 ? 's' : ''} : touche ici pour couper l’alarme
        </button>
      )}

      {upcoming.length > 0 && (
        <section aria-label="Commandes à venir" className="px-4 pt-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-muted">
            <CalendarClock className="size-5" aria-hidden />
            À venir
            <span className="ml-1 rounded-full bg-ink/[0.08] px-2 py-0.5 text-xs text-ink tabular-nums">{upcoming.length}</span>
            <span className="ml-1 text-xs font-semibold normal-case tracking-normal">
              elles passent en préparation {board.ordering.releaseMinutes} min avant l’heure demandée
            </span>
          </h2>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {upcoming.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                now={now}
                isNew={fresh.has(order.id)}
                canCancelPaid={role === 'manager'}
                orange={board.ordering.orangeMinutes}
                red={board.ordering.redMinutes}
                timezone={board.timezone}
                onAck={() => ack(order.id)}
                onStep={(step) => act(order, step)}
                onCancel={() => cancel(order)}
              />
            ))}
          </div>
        </section>
      )}

      <nav aria-label="Étapes" className="grid grid-cols-3 gap-2 px-4 pt-4 lg:hidden">
        {columns.map((col) => {
          const n = activeOrders.filter((o) => o.status === col.key).length;
          return (
            <button
              key={col.key}
              type="button"
              aria-pressed={tab === col.key}
              onClick={() => setTab(col.key)}
              className={cn(
                'flex min-h-14 flex-col items-center justify-center rounded-card border-2 px-1 py-1.5 text-center text-sm font-bold leading-tight transition',
                tab === col.key ? 'border-ink bg-ink text-bg' : cn('border-line bg-surface', col.tone),
              )}
            >
              <span className="text-xl font-extrabold tabular-nums">{n}</span>
              {col.title}
            </button>
          );
        })}
      </nav>

      <main className="grid flex-1 items-start gap-4 p-4 pb-28 lg:grid-cols-3">
        {columns.map((col) => {
          const orders = activeOrders.filter((o) => o.status === col.key);
          return (
            <section key={col.key} aria-label={col.title} className={cn('min-w-0', tab !== col.key && 'hidden lg:block')}>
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
                    canCancelPaid={role === 'manager'}
                    orange={board.ordering.orangeMinutes}
                    red={board.ordering.redMinutes}
                    timezone={board.timezone}
                    onAck={() => ack(order.id)}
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
  order, now, isNew, canCancelPaid, orange, red, timezone, onAck, onStep, onCancel,
}: {
  order: BoardOrder;
  now: number;
  isNew: boolean;
  canCancelPaid: boolean;
  /** seuils d'alerte (minutes) réglés par le gérant */
  orange: number;
  red: number;
  timezone: string;
  onAck: () => void;
  onStep: (step: Step) => void;
  onCancel: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const step = STEP_FOR[order.status];
  const w = waitInfo(order, now, orange, red);
  const paid = order.status !== 'awaiting_payment';
  const canCancel = order.status === 'awaiting_payment' || canCancelPaid;

  const action = {
    awaiting_payment: { label: 'Encaisser', hint: formatPrice(order.totalCents), cls: 'bg-warn text-white', icon: <Wallet className="size-6" aria-hidden /> },
    preparing: { label: 'Prêt', hint: '', cls: 'bg-accent text-accent-fg', icon: <Check className="size-6" strokeWidth={3} aria-hidden /> },
    ready: { label: 'Remis', hint: '', cls: 'bg-ok text-white', icon: <Check className="size-6" strokeWidth={3} aria-hidden /> },
  }[order.status as 'awaiting_payment' | 'preparing' | 'ready'];

  return (
    <article
      onPointerDown={onAck}
      className={cn(
        'overflow-hidden rounded-card border-2 bg-surface shadow-sm transition',
        order.status === 'awaiting_payment' && 'border-warn/60',
        order.status === 'preparing' && (w.tone === 'red' ? 'border-danger bg-danger-soft/40' : w.tone === 'orange' ? 'border-warn' : 'border-accent/50'),
        order.status !== 'preparing' && w.tone === 'red' && 'border-danger',
        order.status === 'ready' && 'border-ok/60',
        isNew && 'anim-pulse ring-4 ring-accent/30',
      )}
    >
      <div className="px-4 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-base font-bold text-muted">
            <span className="text-xl font-extrabold tabular-nums text-ink">#{order.number}</span>
            {order.diningMode === 'dine_in' ? (
              <span className="inline-flex items-center gap-1"><Utensils className="size-4" aria-hidden />Sur place</span>
            ) : (
              <span className="inline-flex items-center gap-1"><ShoppingBag className="size-4" aria-hidden />À emporter</span>
            )}
          </p>
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-base font-extrabold tabular-nums',
              w.tone === 'red' ? 'bg-danger text-white' : w.tone === 'orange' ? 'bg-warn text-white' : 'bg-ink/[0.07] text-ink',
            )}
          >
            <Clock className="size-4" aria-hidden />
            {w.label}
          </span>
        </div>
        <h3 className="mt-1 break-words text-3xl font-extrabold leading-tight tracking-tight">{order.customerName}</h3>
        {order.customerPhone && (
          <a href={`tel:${order.customerPhone.replace(/[^\d+]/g, '')}`} className="mt-0.5 inline-flex items-center gap-1.5 text-base font-bold text-accent">
            <Phone className="size-4" aria-hidden />
            {order.customerPhone}
          </a>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-2 empty:hidden">
          {order.status !== 'awaiting_payment' && (
            <Badge tone={order.paymentMethod === 'online' ? 'ok' : order.status === 'ready' ? 'ok' : 'accent'} className="text-sm uppercase tracking-wide">
              {order.paymentMethod === 'online' ? 'Payé en ligne' : 'Encaissé'}
            </Badge>
          )}
          {order.tableLabel && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-0.5 text-lg font-extrabold text-bg">
              <Utensils className="size-4" aria-hidden />
              Table {order.tableLabel}
            </span>
          )}
          {order.scheduledFor && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-0.5 text-lg font-extrabold text-accent-fg">
              <CalendarClock className="size-4" aria-hidden />
              Pour {formatWhen(new Date(order.scheduledFor), timezone, 'fr')}
            </span>
          )}
          {order.discountCents > 0 && (
            <span className="text-sm font-bold text-ok">Code {order.promoCode} · −{formatPrice(order.discountCents)}</span>
          )}
        </div>
      </div>

      <ul className="mt-3 divide-y divide-line border-t border-line">
        {order.items.map((item, i) => (
          <li key={i} className="px-4 py-3">
            <p className="flex items-start gap-2.5 text-xl font-extrabold leading-tight">
              <span className="grid h-8 min-w-8 shrink-0 place-items-center rounded-lg bg-ink px-1.5 text-lg tabular-nums text-bg">{item.quantity}</span>
              <span className="min-w-0 pt-0.5">
                {loc(item.name, 'fr')}
                {item.isMenu && <span className="ml-2 inline-block rounded bg-accent-soft px-1.5 py-0.5 align-middle text-xs font-extrabold uppercase text-accent">Menu</span>}
              </span>
            </p>
            {item.selections.length > 0 && (
              <dl className="mt-2 grid grid-cols-[minmax(4.5rem,auto)_1fr] items-baseline gap-x-3 gap-y-1">
                {item.selections.map((g, j) => (
                  <div key={j} className="contents">
                    <dt className="text-xs font-bold uppercase tracking-wide text-muted">{loc(g.group, 'fr')}</dt>
                    <dd className="text-lg font-semibold leading-snug">
                      {g.options.map((o) => (o.qty > 1 ? `${o.qty}× ` : '') + loc(o.name, 'fr')).join(', ')}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {item.removed.length > 0 && (
              <p className="mt-2 flex flex-wrap gap-1.5">
                {item.removed.map((r, j) => (
                  <span key={j} className="rounded-md bg-danger px-2 py-0.5 text-sm font-extrabold uppercase text-white">Sans {loc(r, 'fr')}</span>
                ))}
              </p>
            )}
            {item.note && <p className="mt-2 rounded-lg bg-warn-soft px-3 py-1.5 text-base font-bold text-warn">« {item.note} »</p>}
          </li>
        ))}
        {order.note && (
          <li className="bg-warn-soft px-4 py-2.5 text-base font-bold text-warn">« {order.note} »</li>
        )}
      </ul>

      <div className="space-y-2 border-t border-line bg-bg/60 p-3">
        {step && action && (
          <button
            type="button"
            onClick={() => onStep(step)}
            className={cn(
              'flex min-h-16 w-full flex-wrap items-center justify-center gap-x-3 rounded-btn px-3 py-2 text-2xl font-extrabold shadow-sm transition active:scale-[0.98]',
              action.cls,
            )}
          >
            {action.icon}
            {action.label}
            {action.hint && <span className="whitespace-nowrap text-xl font-bold tabular-nums opacity-90">{action.hint}</span>}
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
