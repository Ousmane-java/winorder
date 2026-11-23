'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Faq({ items }: { items: { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="mt-12 divide-y divide-mk-line border-y border-mk-line">
      {items.map(({ q, a }, i) => {
        const on = open === i;
        return (
          <div key={q}>
            <h3>
              <button
                type="button"
                aria-expanded={on}
                aria-controls={`faq-${i}`}
                onClick={() => setOpen(on ? null : i)}
                className="flex w-full items-center justify-between gap-6 py-6 text-left"
              >
                <span className="mk-serif text-[1.45rem] leading-snug md:text-[1.7rem]">{q}</span>
                <span className={cn('grid size-10 shrink-0 place-items-center rounded-full border border-mk-line transition duration-500', on && 'rotate-45 bg-mk-ink text-mk-bg')}>
                  <Plus className="size-[18px]" aria-hidden />
                </span>
              </button>
            </h3>
            <div id={`faq-${i}`} role="region" className={cn('grid transition-[grid-template-rows] duration-500', on ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
              <div className="overflow-hidden">
                <p className="max-w-2xl pb-7 text-[15.5px] leading-relaxed text-mk-muted">{a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
