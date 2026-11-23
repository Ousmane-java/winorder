'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Bouton de démo toujours à portée de pouce sur téléphone, masqué quand le formulaire est à l'écran. */
export function StickyCta({ label }: { label: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const form = document.getElementById('demo');
    let pastHero = false;
    let onForm = false;
    const update = () => setVisible(pastHero && !onForm);
    const onScroll = () => {
      pastHero = window.scrollY > 700;
      update();
    };
    const io = new IntersectionObserver((entries) => {
      onForm = entries.some((e) => e.isIntersecting);
      update();
    });
    if (form) io.observe(form);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <div className={cn('fixed inset-x-0 bottom-0 z-40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition duration-500 md:hidden', visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-6 opacity-0')}>
      <a href="#demo" className="flex h-14 items-center justify-center gap-2 rounded-full bg-mk-ink text-[15px] font-semibold text-mk-bg shadow-2xl">
        {label}
        <ArrowUpRight className="size-4" aria-hidden />
      </a>
    </div>
  );
}
