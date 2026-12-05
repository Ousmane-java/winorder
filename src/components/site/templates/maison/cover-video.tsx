'use client';

import { useSyncExternalStore } from 'react';

const query = '(prefers-reduced-motion: reduce)';
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(query);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

/** Vidéo de couverture : muette, en boucle, jamais lancée si l'appareil demande moins d'animations (l'image prend le relais). */
export function CoverVideo({ src, poster }: { src: string; poster: string | null }) {
  const reduce = useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => true);
  if (reduce) return null;
  return (
    <video
      className="absolute inset-0 size-full object-cover"
      src={src}
      poster={poster ?? undefined}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      aria-hidden
      tabIndex={-1}
    />
  );
}
