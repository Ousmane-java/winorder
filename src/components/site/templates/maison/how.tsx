import type { CSSProperties } from 'react';
import { CreditCard, SlidersHorizontal, Timer, UtensilsCrossed, type LucideIcon } from 'lucide-react';
import type { Locale } from '@/i18n/config';
import { getDesignDict } from '@/i18n/design';
import type { PublicTenant } from '@/lib/data/tenant';
import { SectionHead } from './ui';

/** « Comment commander » en 4 étapes numérotées, adaptées aux réglages du snack (créneaux, paiement en ligne ou au comptoir). */
export function HowToOrder({ tenant, locale }: { tenant: PublicTenant; locale: Locale }) {
  const t = getDesignDict(locale).maison;
  const { scheduleEnabled, payOnlineEnabled, payCounterEnabled } = tenant.settings;
  const pay = payOnlineEnabled && payCounterEnabled ? t.how.s4Both : payOnlineEnabled ? t.how.s4Online : t.how.s4Counter;
  const steps: { icon: LucideIcon; title: string; text: string }[] = [
    { icon: UtensilsCrossed, ...t.how.s1 },
    { icon: SlidersHorizontal, ...t.how.s2 },
    { icon: Timer, ...(scheduleEnabled ? t.how.s3 : t.how.s3Now) },
    { icon: CreditCard, ...pay },
  ];

  return (
    <section id="comment" aria-labelledby="how-title" className="scroll-mt-24 bg-[color-mix(in_srgb,var(--c-accent)_9%,var(--c-bg))] py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-5 md:px-6">
        <div className="mz-rv">
          <SectionHead id="how-title" eyebrow={t.how.eyebrow} title={t.how.title} text={t.how.text} />
        </div>
        <ol className="relative mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {steps.map((s, i) => (
            <li key={i} className="mz-rv relative overflow-hidden rounded-[var(--radius)] bg-surface p-7 shadow-card" style={{ '--d': `${i * 110}ms` } as CSSProperties}>
              <span className="heading pointer-events-none absolute -right-1 -top-4 select-none text-[7rem] leading-none text-accent/[0.12]" aria-hidden>
                {i + 1}
              </span>
              <span className="relative grid size-12 place-items-center rounded-full bg-accent text-accent-fg">
                <s.icon className="size-5" aria-hidden />
              </span>
              <h3 className="heading relative mt-6 text-2xl leading-tight">
                <span className="sr-only">{i + 1}. </span>
                {s.title}
              </h3>
              <p className="relative mt-2 text-[15px] leading-relaxed text-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
