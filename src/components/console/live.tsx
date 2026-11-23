'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw, Volume2, VolumeX } from 'lucide-react';

/** Actualise la page toutes les N secondes tant qu'elle est visible : les chiffres et les alertes restent en direct. */
export function LiveRefresh({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  const [spin, setSpin] = useState(false);
  const [last, setLast] = useState<Date | null>(null);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      setSpin(true);
      router.refresh();
      setLast(new Date());
      setTimeout(() => setSpin(false), 900);
    };
    const id = setInterval(tick, seconds * 1000);
    const onVisible = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [router, seconds]);

  return (
    <span className="inline-flex items-center gap-2 text-xs font-semibold text-muted" aria-live="off">
      <RefreshCw className={`size-3.5 ${spin ? 'animate-spin' : ''}`} aria-hidden />
      En direct · mise à jour toutes les {seconds} s{last ? ` · ${last.toLocaleTimeString('fr-FR')}` : ''}
    </span>
  );
}

/**
 * Surveille le nombre d'alertes critiques : le titre de l'onglet l'affiche (« (2) Console »),
 * et un son prévient quand une NOUVELLE alerte critique apparaît (si le son est activé).
 */
export function AlertWatcher({ critical }: { critical: number }) {
  const [sound, setSound] = useState(false);
  const previous = useRef(critical);
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- préférence lue une fois au montage
      setSound(localStorage.getItem('wo-console-sound') === '1');
    } catch {
      /* ignoré */
    }
  }, []);

  useEffect(() => {
    document.title = critical > 0 ? `(${critical}) ⚠ Console Winorder` : 'Console · Winorder';
  }, [critical]);

  useEffect(() => {
    if (critical > previous.current && sound) {
      const ctx = audio.current;
      if (ctx) {
        [660, 880, 660].forEach((f, i) => {
          const t = ctx.currentTime + i * 0.2;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          osc.frequency.value = f;
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.2);
        });
      }
      navigator.vibrate?.([200, 100, 200]);
    }
    previous.current = critical;
  }, [critical, sound]);

  const toggle = () => {
    const next = !sound;
    if (next) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audio.current ??= new Ctor();
      void audio.current.resume();
    }
    setSound(next);
    try {
      localStorage.setItem('wo-console-sound', next ? '1' : '0');
    } catch {
      /* ignoré */
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={sound}
      className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-xs font-bold text-muted transition hover:border-ink/30 hover:text-ink"
    >
      {sound ? <Volume2 className="size-3.5" aria-hidden /> : <VolumeX className="size-3.5" aria-hidden />}
      Alerte sonore {sound ? 'activée' : 'désactivée'}
    </button>
  );
}
