'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, BellRing, ChefHat, ShoppingBag } from 'lucide-react';
import { ItemImage } from '@/components/site/item-image';
import type { Mk } from '@/lib/marketing/dictionary';
import { Rich } from './rich';

/**
 * Le VRAI site de démonstration, dans un téléphone, utilisable tout de suite.
 * C'est la meilleure preuve : le propriétaire commande lui-même un tacos avant de nous parler.
 */
export function PhoneDemo({ t, src }: { t: Mk['phone']; src: string }) {
  const [started, setStarted] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // on laisse la page s'afficher d'abord, puis on charge la démo (page d'accueil rapide)
  useEffect(() => {
    const t = setTimeout(() => setStarted(true), 700);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="relative mx-auto w-[300px] sm:w-[320px]">
      {/* notifications qui défilent : la commande vue côté cuisine */}
      <div className="pointer-events-none absolute inset-0 z-20 hidden motion-reduce:hidden xl:block" aria-hidden>
        <Chip delay={0} className="-left-40 top-24" icon={<ShoppingBag className="size-4" />} title={t.chips[0]!.title} text={t.chips[0]!.text} />
        <Chip delay={4} className="-right-36 top-1/2" icon={<ChefHat className="size-4" />} title={t.chips[1]!.title} text={t.chips[1]!.text} />
        <Chip delay={8} className="-left-36 bottom-28" icon={<BellRing className="size-4" />} title={t.chips[2]!.title} text={t.chips[2]!.text} tone="ok" />
      </div>

      <div className="mk-float relative rounded-[2.8rem] bg-[#0d0c0b] p-[9px] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.55)] ring-1 ring-black/30">
        <div className="relative h-[600px] overflow-hidden rounded-[2.2rem] bg-[#fdf3e1] sm:h-[640px]">
          <div className="absolute left-1/2 top-2 z-20 h-5 w-24 -translate-x-1/2 rounded-full bg-[#0d0c0b]" aria-hidden />
          {started && (
            <iframe
              src={src}
              title={t.iframeTitle}
              loading="lazy"
              onLoad={() => setLoaded(true)}
              className="absolute inset-0 size-full border-0"
            />
          )}
          {!loaded && (
            <div className="absolute inset-0 z-10 grid place-items-center bg-[#fdf3e1]">
              <div className="text-center">
                <ItemImage visual={{ kind: 'tacos', tone: '#E6B35E', n: 2 }} className="mx-auto size-28 rounded-full" art="bleed" />
                <p className="mt-4 text-sm font-semibold text-[#6b5a45]">{t.loading}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <p className="mt-6 text-center text-sm text-mk-muted">
        <Rich text={t.caption} />
      </p>
      <a
        href={src}
        target="_blank"
        rel="noopener"
        className="mx-auto mt-2 flex w-fit items-center gap-1.5 text-sm font-semibold text-mk-ink underline decoration-mk-line underline-offset-4 transition hover:decoration-mk-ink"
      >
        {t.fullscreen}
        <ArrowUpRight className="size-4" aria-hidden />
      </a>
    </div>
  );
}

function Chip({ delay, className, icon, title, text, tone }: { delay: number; className: string; icon: React.ReactNode; title: string; text: string; tone?: 'ok' }) {
  return (
    <div
      className={`absolute flex w-52 items-center gap-3 rounded-2xl border border-mk-line bg-mk-card/95 p-3 shadow-xl backdrop-blur ${className}`}
      style={{ opacity: 0, animation: `mk-chip 12s ease-in-out ${delay}s infinite` }}
    >
      <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${tone === 'ok' ? 'bg-[#2f7a4f] text-white' : 'bg-mk-signal text-white'}`}>{icon}</span>
      <span className="min-w-0 leading-tight">
        <span className="block text-[13px] font-semibold">{title}</span>
        <span className="block truncate text-xs text-mk-muted">{text}</span>
      </span>
    </div>
  );
}
