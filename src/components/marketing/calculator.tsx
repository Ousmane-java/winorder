'use client';

import { useState } from 'react';
import { useTween } from '@/components/site/animated-number';
import type { Mk, MkLocale } from '@/lib/marketing/dictionary';
import { Rich } from './rich';

const eur = (n: number, lang: MkLocale) => new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);

function Slider({ id, label, hint, value, min, max, step = 1, unit, onChange }: { id: string; label: string; hint?: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (n: number) => void }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-[14.5px] font-medium">
          {label}
          {hint && <span className="mt-0.5 block text-xs font-normal text-mk-muted">{hint}</span>}
        </label>
        <output htmlFor={id} className="mk-serif shrink-0 text-3xl tabular-nums">
          {value}
          <span className="ml-1 text-base text-mk-muted">{unit}</span>
        </output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-4 w-full" />
    </div>
  );
}

/**
 * Simulation : ce que coûte la prise de commande « à la main » ou via une plateforme.
 * Les chiffres sont ceux que le propriétaire saisit ; rien n'est présenté comme une promesse.
 */
export function Calculator({ t, lang }: { t: Mk['calc']; lang: MkLocale }) {
  const [orders, setOrders] = useState(40);
  const [basket, setBasket] = useState(12);
  const [platformShare, setPlatformShare] = useState(30);
  const [commission, setCommission] = useState(25);
  const [handShare, setHandShare] = useState(40);

  const days = 30;
  const monthlySales = orders * days * basket;
  const commissions = Math.round(monthlySales * (platformShare / 100) * (commission / 100));
  const hours = Math.round((orders * days * (handShare / 100) * 3) / 60);

  const shownCommission = useTween(commissions);
  const shownHours = useTween(hours);

  return (
    <div className="mt-14 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="space-y-9 rounded-[2rem] border border-mk-line bg-mk-card p-7 md:p-10">
        <Slider id="calc-orders" label={t.orders} value={orders} min={5} max={200} step={5} unit="" onChange={setOrders} />
        <Slider id="calc-basket" label={t.basket} value={basket} min={5} max={40} unit="€" onChange={setBasket} />
        <Slider id="calc-share" label={t.share} value={platformShare} min={0} max={100} step={5} unit="%" onChange={setPlatformShare} />
        <Slider id="calc-comm" label={t.commission} hint={t.commissionHint} value={commission} min={0} max={35} unit="%" onChange={setCommission} />
        <Slider id="calc-hand" label={t.hand} value={handShare} min={0} max={100} step={5} unit="%" onChange={setHandShare} />
      </div>

      <div className="mk-dark flex flex-col justify-between rounded-[2rem] p-7 md:p-10">
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-mk-muted">{t.resultKicker}</p>
          <div className="mt-8 border-b border-mk-line pb-8">
            <p className="mk-serif text-[clamp(3rem,6vw,4.4rem)] leading-none tabular-nums" aria-live="polite">
              {eur(shownCommission, lang)}
            </p>
            <p className="mt-3 text-[15px] text-mk-muted">{t.commissionsLabel}</p>
          </div>
          <div className="pt-8">
            <p className="mk-serif text-[clamp(2.6rem,5vw,3.6rem)] leading-none tabular-nums" aria-live="polite">
              {shownHours} {t.hoursUnit}
            </p>
            <p className="mt-3 text-[15px] text-mk-muted">{t.hoursLabel}</p>
          </div>
        </div>
        <div className="mt-10">
          <p className="text-[15px] leading-relaxed">
            <Rich text={t.outro} />
          </p>
          <a href="#demo" className="mt-6 inline-flex h-12 items-center rounded-full bg-mk-ink px-7 text-[14.5px] font-semibold text-mk-bg transition hover:opacity-90">
            {t.cta}
          </a>
          <p className="mt-4 text-xs leading-relaxed text-mk-muted">
            {t.disclaimer}
          </p>
        </div>
      </div>
    </div>
  );
}
