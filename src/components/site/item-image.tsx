'use client';

import { useState } from 'react';
import { FoodArt } from '@/components/visuals/food-art';
import type { Visual } from '@/lib/visuals';
import { cn } from '@/lib/utils';

/**
 * Photo d'un produit, d'une sauce, d'un supplément… Si le snack n'a pas encore envoyé de photo
 * (ou si elle ne charge pas), une illustration propre prend la place : jamais de case vide.
 */
export function ItemImage({
  src,
  visual,
  alt = '',
  className,
  art = 'contain',
}: {
  src?: string | null;
  visual: Visual;
  alt?: string;
  className?: string;
  /** `contain` : illustration entière avec marges ; `bleed` : illustration plus grande qui déborde (grandes vignettes) */
  art?: 'contain' | 'bleed';
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const showPhoto = Boolean(src) && !failed;

  return (
    <div
      className={cn('relative isolate overflow-hidden', className)}
      style={{
        background: `radial-gradient(120% 120% at 28% 12%, color-mix(in srgb, ${visual.tone} 24%, var(--c-surface)), color-mix(in srgb, ${visual.tone} 9%, var(--c-bg)))`,
      }}
    >
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element -- photo envoyée par le snack, servie par son stockage
        <img
          src={src!}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn('absolute inset-0 size-full object-cover transition-opacity duration-500', loaded ? 'opacity-100' : 'opacity-0')}
        />
      ) : null}
      {(!showPhoto || !loaded) && (
        <div className={cn('absolute inset-0', art === 'contain' ? 'p-[14%]' : 'p-[6%]')}>
          <div className="relative size-full">
            <FoodArt visual={visual} title={alt || undefined} />
          </div>
        </div>
      )}
    </div>
  );
}
