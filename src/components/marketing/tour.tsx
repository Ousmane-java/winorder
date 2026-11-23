'use client';

import { useState } from 'react';
import { BarChart3, Check, ChefHat, Smartphone } from 'lucide-react';
import type { Mk, MkLocale } from '@/lib/marketing/dictionary';
import { ItemImage } from '@/components/site/item-image';
import { resolveVisual, type Visual } from '@/lib/visuals';
import { cn } from '@/lib/utils';

const v = (fr: string, parent: string): Visual => resolveVisual({ name: { fr }, of: 'option', parent: { fr: parent } });

const TAB_ICONS = [Smartphone, ChefHat, BarChart3];

const CYCLE_MS = 9000;

/** Visite guidée du produit : trois écrans, un onglet qui avance tout seul (et s'arrête dès qu'on touche). */
export function Tour({ t, lang }: { t: Mk['tour']; lang: MkLocale }) {
  const TABS = t.tabs;
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  return (
    <div className="mt-14 grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-12" onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}>
      <div role="tablist" aria-label={t.tablist} className="flex flex-col gap-3">
        {TABS.map((tab, i) => {
          const on = i === active;
          const Icon = TAB_ICONS[i]!;
          return (
            <div
              key={tab.label}
              className={cn(
                'relative overflow-hidden rounded-3xl border transition-colors duration-500',
                on ? 'border-mk-ink/25 bg-mk-card shadow-sm' : 'border-mk-line bg-transparent hover:bg-mk-card/60',
              )}
            >
              <button
                type="button"
                role="tab"
                id={`tour-tab-${i}`}
                aria-selected={on}
                aria-controls={`tour-panel-${i}`}
                onClick={() => setActive(i)}
                className="flex w-full items-center gap-4 p-5 text-left"
              >
                <span className={cn('grid size-11 shrink-0 place-items-center rounded-2xl transition-colors', on ? 'bg-mk-ink text-mk-bg' : 'bg-mk-ink/[0.07]')}>
                  <Icon className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="block text-[11px] font-medium uppercase tracking-[0.16em] text-mk-muted">{tab.label}</span>
                  <span className="mk-serif block text-2xl leading-tight">{tab.title}</span>
                </span>
              </button>
              <div className={cn('grid transition-[grid-template-rows] duration-500', on ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
                <div className="overflow-hidden">
                  <ul className="space-y-3 px-5 pb-6 pl-[4.75rem] text-[14.5px] leading-relaxed text-mk-muted">
                    {tab.points.map((p) => (
                      <li key={p} className="flex gap-2.5">
                        <Check className="mt-1 size-4 shrink-0 text-mk-bronze" strokeWidth={2.5} aria-hidden />
                        {p}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              {on && (
                <span className="absolute inset-x-0 bottom-0 h-[3px] bg-mk-ink/10" aria-hidden>
                  <span
                    key={`${active}`}
                    className="block h-full origin-left bg-mk-bronze"
                    style={{ animation: `mk-fill ${CYCLE_MS}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running' }}
                    onAnimationEnd={() => setActive((a) => (a + 1) % TABS.length)}
                  />
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="relative">
        <div
          id={`tour-panel-${active}`}
          role="tabpanel"
          aria-labelledby={`tour-tab-${active}`}
          key={active}
          className="anim-fade overflow-hidden rounded-[2rem] border border-mk-line bg-mk-card p-3 shadow-[0_30px_70px_-40px_rgba(0,0,0,0.5)] md:p-4"
        >
          <div className="mb-3 flex items-center gap-1.5 px-2" aria-hidden>
            <span className="size-2.5 rounded-full bg-mk-ink/15" />
            <span className="size-2.5 rounded-full bg-mk-ink/15" />
            <span className="size-2.5 rounded-full bg-mk-ink/15" />
          </div>
          <div className="h-[430px] overflow-hidden rounded-3xl md:h-[470px]">
            {active === 0 && <MockClient t={t.mock} />}
            {active === 1 && <MockKitchen t={t.mock} />}
            {active === 2 && <MockAdmin t={t.mock} lang={lang} />}
          </div>
        </div>
        <p className="mt-3 text-center text-xs text-mk-muted">{t.note}</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ écran client */

function MockClient({ t }: { t: Mk['tour']['mock'] }) {
  const tokens = [v('Kebab', 'Viandes'), v('Steak', 'Viandes'), v('Salade', 'Crudités'), v('Tomate', 'Crudités'), v('Blanche', 'Sauces'), v('Harissa', 'Sauces')];
  return (
    <div className="flex h-full flex-col bg-[#fdf3e1] text-[#2a1d12]">
      <div className="flex flex-1 items-center justify-center">
        <div className="relative size-[230px] md:size-[260px]">
          <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" aria-hidden>
            <circle cx="50" cy="50" r="47" fill="none" stroke="#2a1d12" strokeOpacity=".12" strokeWidth="1.6" />
            <circle cx="50" cy="50" r="47" fill="none" stroke="#d4452c" strokeWidth="2.4" strokeLinecap="round" pathLength={1} strokeDasharray="1" style={{ animation: 'mk-draw 9s linear infinite' }} />
          </svg>
          <div className="absolute inset-[17%] rounded-full shadow-2xl ring-[5px] ring-white">
            <ItemImage visual={{ kind: 'tacos', tone: '#E6B35E', n: 2 }} className="size-full rounded-full" art="bleed" />
          </div>
          {tokens.map((t, i) => {
            const a = ((-90 + (i * 360) / 8) * Math.PI) / 180;
            return (
              <div
                key={i}
                className="absolute w-[18%]"
                style={{ left: `${50 + 41 * Math.cos(a)}%`, top: `${50 + 41 * Math.sin(a)}%`, aspectRatio: '1', transform: 'translate(-50%,-50%)' }}
              >
                <div className="size-full" style={{ opacity: 0, animation: `mk-pop 9s cubic-bezier(.2,1.3,.4,1) ${i * 1.1}s infinite` }}>
                  <ItemImage visual={t} className="size-full rounded-full shadow-lg ring-[3px] ring-white" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="border-t border-[#2a1d12]/10 bg-white/70 p-4">
        <div className="mb-3 flex gap-1.5" aria-hidden>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} className={cn('h-1.5 flex-1 rounded-full', i < 3 ? 'bg-[#d4452c]' : 'bg-[#2a1d12]/15')} />
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-bold">{t.product}</p>
            <p className="text-sm text-[#6b5a45]">{t.choices}</p>
          </div>
          <span className="rounded-full bg-[#d4452c] px-6 py-3 text-sm font-bold text-white">{t.next}</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ écran cuisine */

function Order({ n, name, items, badge, tone, action, animated }: { n: number; name: string; items: string; badge: string; tone: 'warn' | 'ok' | 'accent'; action: string; animated?: boolean }) {
  const tones = { warn: 'bg-amber-100 text-amber-800', ok: 'bg-emerald-100 text-emerald-800', accent: 'bg-blue-100 text-blue-800' };
  return (
    <div
      className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm"
      style={animated ? { opacity: 0, animation: 'mk-drop 9s ease-in-out infinite' } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold text-gray-400">#{n}</p>
          <p className="text-lg font-extrabold leading-tight text-gray-900">{name}</p>
        </div>
        <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase', tones[tone])}>{badge}</span>
      </div>
      <p className="mt-1.5 text-[12.5px] leading-snug text-gray-600">{items}</p>
      <span className={cn('mt-2.5 block rounded-xl py-2 text-center text-sm font-bold text-white', tone === 'warn' ? 'bg-amber-600' : tone === 'ok' ? 'bg-emerald-600' : 'bg-blue-600')}>{action}</span>
    </div>
  );
}

function MockKitchen({ t }: { t: Mk['tour']['mock'] }) {
  return (
    <div className="grid h-full grid-cols-3 gap-2.5 bg-gray-100 p-3 md:gap-3 md:p-4">
      {[
        { title: t.toCollect, c: 'text-amber-700' },
        { title: t.preparing, c: 'text-blue-700' },
        { title: t.ready, c: 'text-emerald-700' },
      ].map((col, i) => (
        <div key={col.title} className="min-w-0 space-y-2.5">
          <p className={cn('text-[11px] font-extrabold uppercase tracking-wide', col.c)}>{col.title}</p>
          {i === 0 && <Order animated n={6} name="Sofia" items={t.menuItem} badge={t.badgeToCollect} tone="warn" action={t.paid} />}
          {i === 1 && (
            <>
              <Order n={5} name="Karim" items={t.tacosItem} badge={t.badgeOnline} tone="accent" action={t.done} />
              <Order n={4} name="Léa" items={t.friesItem} badge={t.badgePaid} tone="accent" action={t.done} />
            </>
          )}
          {i === 2 && <Order n={3} name="Yanis" items={t.galetteItem} badge={t.badgeReady} tone="ok" action={t.handed} />}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ tableau de bord */

function Toggle({ animated }: { animated?: boolean }) {
  return (
    <span className="relative block h-5 w-9 rounded-full bg-[#2f7a4f]" style={animated ? { animation: 'mk-toggle 6s ease-in-out infinite' } : undefined}>
      <span className="absolute left-0.5 top-0.5 block size-4 rounded-full bg-white shadow" style={{ transform: 'translateX(14px)', ...(animated ? { animation: 'mk-knob 6s ease-in-out infinite' } : {}) }} />
    </span>
  );
}

function MockAdmin({ t, lang }: { t: Mk['tour']['mock']; lang: MkLocale }) {
  const money = (n: number, d = 0) => new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  return (
    <div className="h-full space-y-3 bg-gray-50 p-3 text-gray-900 md:p-4">
      <div className="grid grid-cols-3 gap-2.5">
        {[
          [t.today, money(482)],
          [t.orders, '38'],
          [t.basket, money(12.7, 2)],
        ].map(([k, val]) => (
          <div key={k} className="rounded-2xl border border-gray-200 bg-white p-3">
            <p className="text-[11px] font-semibold text-gray-500">{k}</p>
            <p className="mt-0.5 text-xl font-extrabold tabular-nums md:text-2xl">{val}</p>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-gray-200 bg-white p-3">
        <p className="text-[11px] font-semibold text-gray-500">{t.week}</p>
        <svg viewBox="0 0 300 90" className="mt-2 h-24 w-full" aria-hidden>
          <path d="M0 80 C 30 70, 50 74, 80 56 S 130 62, 160 40 S 220 46, 250 24 S 285 14, 300 10" fill="none" stroke="#a8895a" strokeWidth="3" strokeLinecap="round" pathLength={1} strokeDasharray="1" style={{ animation: 'mk-draw 2.4s ease-out forwards' }} />
        </svg>
      </div>
      <div className="rounded-2xl border border-gray-200 bg-white">
        {[
          [lang === 'en' ? 'Tacos 2 meats' : 'Tacos 2 viandes', money(8, 2), false],
          [lang === 'en' ? 'Kebab Burger' : 'Burger Kebab', money(8.5, 2), true],
          [lang === 'en' ? 'Kebab wrap' : 'Galette Kebab', money(7, 2), false],
        ].map(([name, price, animated]) => (
          <div key={name as string} className="flex items-center gap-3 border-b border-gray-100 p-3 last:border-0">
            <ItemImage visual={resolveVisual({ name: { fr: name as string }, of: 'product' })} className="size-10 shrink-0 rounded-xl" />
            <span className="flex-1 text-sm font-bold">{name}</span>
            <span className="text-sm font-semibold tabular-nums text-gray-500">{price}</span>
            <Toggle animated={animated as boolean} />
          </div>
        ))}
      </div>
    </div>
  );
}
