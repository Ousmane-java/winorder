'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Permission = 'unsupported' | NotificationPermission;

type AudioCtor = typeof AudioContext;

/**
 * Alerte « ta commande est prête » : son + vibration + titre d'onglet clignotant + notification du navigateur si le client l'a autorisée.
 * - Le son est débloqué par la PREMIÈRE interaction du client avec la page (règle des navigateurs, surtout sur iPhone).
 * - La notification n'est JAMAIS demandée toute seule : seulement quand le client touche le bouton prévu pour ça.
 * - Rien ne se déclenche si la commande était déjà prête à l'ouverture de la page.
 */
export function useReadyAlert({ status, title, body, active }: { status: string; title: string; body: string; active: boolean }) {
  const ctx = useRef<AudioContext | null>(null);
  const previous = useRef(status);
  const blink = useRef<ReturnType<typeof setInterval> | null>(null);
  const [permission, setPermission] = useState<Permission>('unsupported');

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- l'état des notifications n'est connu qu'une fois le navigateur disponible
    setPermission(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  }, []);

  // déblocage du son à la première interaction
  useEffect(() => {
    if (!active) return;
    const unlock = () => {
      try {
        const Ctor: AudioCtor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
        if (!Ctor) return;
        ctx.current ??= new Ctor();
        void ctx.current.resume();
      } catch {
        /* son indisponible : la vibration et le titre restent */
      }
    };
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, unlock, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, unlock));
  }, [active]);

  const chime = useCallback(() => {
    const c = ctx.current;
    if (!c || c.state === 'closed') return;
    // trois fois la même petite mélodie, pour qu'on l'entende même dans une poche ou un comptoir bruyant
    for (let round = 0; round < 3; round++) {
      [784, 1047, 1319].forEach((freq, i) => {
        const t = c.currentTime + round * 1.1 + i * 0.17;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.45, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        osc.connect(gain).connect(c.destination);
        osc.start(t);
        osc.stop(t + 0.27);
      });
    }
  }, []);

  const stopBlink = useCallback(() => {
    if (blink.current) clearInterval(blink.current);
    blink.current = null;
  }, []);

  useEffect(() => {
    const wasReady = previous.current === 'ready';
    previous.current = status;
    if (wasReady || status !== 'ready') return;

    chime();
    navigator.vibrate?.([220, 120, 220, 120, 400]);

    // titre d'onglet qui clignote jusqu'au retour du client sur la page (ou 90 secondes)
    const original = document.title;
    let on = false;
    stopBlink();
    blink.current = setInterval(() => {
      on = !on;
      document.title = on ? `✅ ${title}` : original;
    }, 1000);
    const end = setTimeout(() => {
      stopBlink();
      document.title = original;
    }, 90_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        stopBlink();
        document.title = original;
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState === 'hidden') {
      try {
        // la notification du téléphone porte l'icône du restaurant (celle de l'onglet)
        const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"][sizes="192x192"]')?.href;
        new Notification(title, { body, icon, tag: 'order-ready', requireInteraction: true });
      } catch {
        /* certains mobiles exigent un service worker : le son et la vibration suffisent */
      }
    }
    return () => {
      clearTimeout(end);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [status, title, body, chime, stopBlink]);

  useEffect(() => stopBlink, [stopBlink]);

  const requestPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') return;
    try {
      setPermission(await Notification.requestPermission());
    } catch {
      /* ignoré */
    }
  }, []);

  return { permission, requestPermission };
}
