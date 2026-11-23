import { ArrowRight, Check } from 'lucide-react';
import type { Mk } from '@/lib/marketing/dictionary';
import { PhoneDemo } from './phone-demo';
import { Rich } from './rich';

export function Hero({ t, phone, demoPath }: { t: Mk['hero']; phone: Mk['phone']; demoPath: string }) {
  return (
    <section className="mk-lines relative overflow-hidden pb-24 pt-32 md:pt-40" aria-labelledby="hero-title">
      <div className="mx-auto grid max-w-6xl items-center gap-16 px-5 lg:grid-cols-[1.05fr_0.95fr] md:px-8">
        <div>
          <p className="mk-in flex items-center gap-3 text-[12px] font-medium uppercase tracking-[0.18em] text-mk-muted">
            <span className="h-px w-8 shrink-0 bg-mk-bronze" aria-hidden />
            {t.eyebrow}
          </p>
          <h1 id="hero-title" className="mk-serif mk-in mt-7 text-[clamp(3rem,8.2vw,6.2rem)] leading-[0.98]" style={{ ['--d' as string]: '80ms' }}>
            <span className="text-mk-muted">{t.line1}</span>
            <br />
            <Rich text={t.line2} />
          </h1>
          <p className="mk-in mt-8 max-w-xl text-[17px] leading-relaxed text-mk-muted" style={{ ['--d' as string]: '180ms' }}>
            <Rich text={t.sub} />
          </p>
          <div className="mk-in mt-10 flex flex-wrap items-center gap-4" style={{ ['--d' as string]: '280ms' }}>
            <a href="#demo" className="group inline-flex h-14 items-center gap-3 rounded-full bg-mk-ink pl-7 pr-2 text-[15px] font-semibold text-mk-bg transition hover:opacity-90">
              {t.cta}
              <span className="grid size-10 place-items-center rounded-full bg-mk-bg text-mk-ink transition group-hover:translate-x-0.5">
                <ArrowRight className="size-[18px]" aria-hidden />
              </span>
            </a>
            <a href="#produit" className="px-2 text-[15px] font-semibold text-mk-ink underline decoration-mk-line underline-offset-[6px] transition hover:decoration-mk-ink">
              {t.how}
            </a>
          </div>
          <ul className="mk-in mt-10 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-mk-muted" style={{ ['--d' as string]: '380ms' }}>
            {t.points.map((p) => (
              <li key={p} className="flex items-center gap-2">
                <Check className="size-4 text-mk-bronze" strokeWidth={2.5} aria-hidden />
                {p}
              </li>
            ))}
          </ul>
        </div>

        <div className="mk-in" style={{ ['--d' as string]: '200ms' }}>
          <PhoneDemo t={phone} src={demoPath} />
        </div>
      </div>
    </section>
  );
}
