import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Bike,
  BellRing,
  Camera,
  ChefHat,
  CreditCard,
  Globe,
  Heart,
  LineChart,
  MessageCircle,
  Palette,
  Play,
  Printer,
  Send,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  Timer,
  Video,
} from 'lucide-react';
import { ItemImage } from '@/components/site/item-image';
import type { Mk } from '@/lib/marketing/dictionary';
import type { Visual } from '@/lib/visuals';
import { Logo, Mark } from './brand';
import { Rich } from './rich';
import { Spot } from './spotlight';

export const RevealBlock = ({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) => (
  <div className={`mk-reveal ${className}`} style={{ ['--d' as string]: `${delay}ms` }}>
    {children}
  </div>
);

export const Eyebrow = ({ children }: { children: ReactNode }) => (
  <p className="flex items-center gap-3 text-[12px] font-medium uppercase tracking-[0.18em] text-mk-muted">
    <span className="h-px w-8 shrink-0 bg-mk-bronze" aria-hidden />
    {children}
  </p>
);

/** Titre de section : petite étiquette + grand titre serif (les *mots* entre étoiles passent en bronze italique). */
export function SectionHead({ id, eyebrow, title, wide }: { id: string; eyebrow: string; title: string; wide?: boolean }) {
  return (
    <>
      <RevealBlock>
        <Eyebrow>{eyebrow}</Eyebrow>
      </RevealBlock>
      <RevealBlock delay={80}>
        <h2 id={id} className={`mk-serif mt-7 text-[clamp(2.2rem,5.2vw,4.2rem)] leading-[1.05] ${wide ? 'max-w-4xl' : 'max-w-3xl'}`}>
          <Rich text={title} />
        </h2>
      </RevealBlock>
    </>
  );
}

/* ------------------------------------------------------------------ bandeau */

const STRIP: Visual[] = [
  { kind: 'tacos', tone: '#E6B35E' },
  { kind: 'burger', tone: '#D99A4E' },
  { kind: 'sandwich', tone: '#DDAA62' },
  { kind: 'wrap', tone: '#E9C27A' },
  { kind: 'salad', tone: '#5FA845' },
  { kind: 'fries', tone: '#F2C14E' },
  { kind: 'drink', tone: '#F59E0B', variant: 'can' },
  { kind: 'dessert', tone: '#C58E55', variant: 'tiramisu' },
];

export function Strip({ t }: { t: Mk['strip'] }) {
  const items = [...t.words.map((w, i) => [w, STRIP[i]!] as const), ...t.words.map((w, i) => [w, STRIP[i]!] as const)];
  return (
    <section className="overflow-hidden border-y border-mk-line py-6" aria-label={t.aria}>
      <div className="mk-marquee flex w-max gap-12" aria-hidden>
        {items.map(([label, visual], i) => (
          <span key={i} className="flex items-center gap-3">
            <ItemImage visual={visual} className="size-11 rounded-full" />
            <span className="mk-serif text-3xl text-mk-ink/80">{label}</span>
            <span className="ml-9 text-mk-bronze">✦</span>
          </span>
        ))}
      </div>
      <p className="sr-only">{t.sr}</p>
    </section>
  );
}

/* ------------------------------------------------------------------ problème */

export function Problem({ t }: { t: Mk['problem'] }) {
  return (
    <section className="mk-dark py-24 md:py-32" aria-labelledby="problem-title">
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        <SectionHead id="problem-title" eyebrow={t.eyebrow} title={t.title} wide />
        <div className="mt-14 grid overflow-hidden rounded-[2rem] border border-mk-line md:grid-cols-3">
          {t.pains.map((p, i) => (
            <RevealBlock key={p.title} delay={i * 120} className="border-mk-line p-8 md:border-r md:p-10 md:last:border-r-0 [&:not(:last-child)]:border-b md:[&:not(:last-child)]:border-b-0">
              <p className="text-xs tabular-nums text-mk-muted">0{i + 1}</p>
              <h3 className="mk-serif mt-6 text-[1.7rem] leading-tight">{p.title}</h3>
              <p className="mt-4 text-[14.5px] leading-relaxed text-mk-muted">{p.text}</p>
            </RevealBlock>
          ))}
        </div>
        <RevealBlock delay={100}>
          <p className="mt-12 max-w-2xl text-lg leading-relaxed text-mk-muted">
            <Rich text={t.outro} />
          </p>
        </RevealBlock>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ fonctions */

const FEATURE_ICONS = [Palette, SlidersHorizontal, Bike, CreditCard, ChefHat, Timer, Camera, BellRing, ShieldCheck];

export function Features({ t }: { t: Mk['features'] }) {
  return (
    <section id="fonctions" className="py-24 md:py-32" aria-labelledby="features-title">
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        <SectionHead id="features-title" eyebrow={t.eyebrow} title={t.title} />
        <div className="mt-14 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {t.items.map((item, i) => {
            const Icon = FEATURE_ICONS[i] ?? Palette;
            return (
              <RevealBlock key={item.title} delay={(i % 3) * 90}>
                <Spot className="h-full rounded-[1.75rem] border border-mk-line bg-mk-card p-7 transition-colors duration-500 hover:border-mk-ink/25 md:p-8">
                  <span className="grid size-12 place-items-center rounded-2xl bg-mk-ink text-mk-bg">
                    <Icon className="size-[22px]" aria-hidden />
                  </span>
                  <h3 className="mk-serif mt-7 text-[1.65rem] leading-tight">{item.title}</h3>
                  <p className="mt-3 text-[14.5px] leading-relaxed text-mk-muted">{item.text}</p>
                </Spot>
              </RevealBlock>
            );
          })}
        </div>
        <RevealBlock delay={200} className="mt-4">
          <div className="flex flex-col gap-6 rounded-[1.75rem] border border-dashed border-mk-ink/25 p-7 md:flex-row md:items-center md:justify-between md:p-8">
            <div className="flex items-center gap-4">
              <span className="rounded-full bg-mk-signal/12 px-3 py-1 text-xs font-bold uppercase tracking-wide text-mk-signal">{t.soon.badge}</span>
              <p className="mk-serif text-2xl">{t.soon.title}</p>
            </div>
            <ul className="flex flex-wrap gap-x-8 gap-y-3 text-[14.5px] text-mk-muted">
              <li className="flex items-center gap-2">
                <Printer className="size-4 text-mk-bronze" aria-hidden />
                {t.soon.items[0]}
              </li>
              <li className="flex items-center gap-2">
                <Globe className="size-4 text-mk-bronze" aria-hidden />
                {t.soon.items[1]}
              </li>
            </ul>
          </div>
        </RevealBlock>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ marketing */

const PILLAR_ICONS = [Target, Video, Share2, LineChart];

export function Growth({ t }: { t: Mk['growth'] }) {
  return (
    <section id="marketing" className="mk-dark py-24 md:py-32" aria-labelledby="growth-title">
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        <div className="grid gap-14 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <SectionHead id="growth-title" eyebrow={t.eyebrow} title={t.title} wide />
            <RevealBlock delay={140}>
              <p className="mt-7 max-w-xl text-[17px] leading-relaxed text-mk-muted">
                <Rich text={t.intro} />
              </p>
            </RevealBlock>
            <div className="mt-10 grid gap-4 sm:grid-cols-2">
              {t.pillars.map((p, i) => {
                const Icon = PILLAR_ICONS[i] ?? Target;
                return (
                  <RevealBlock key={p.title} delay={i * 90}>
                    <div className="h-full rounded-3xl border border-mk-line bg-mk-card p-6">
                      <span className="grid size-10 place-items-center rounded-xl bg-mk-signal text-white">
                        <Icon className="size-[18px]" aria-hidden />
                      </span>
                      <h3 className="mk-serif mt-5 text-2xl">{p.title}</h3>
                      <p className="mt-2 text-[14px] leading-relaxed text-mk-muted">{p.text}</p>
                    </div>
                  </RevealBlock>
                );
              })}
            </div>
          </div>

          <RevealBlock delay={120}>
            <SocialMock t={t.mock} />
          </RevealBlock>
        </div>

        <div className="mt-20">
          <RevealBlock>
            <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-mk-muted">{t.planTitle}</p>
          </RevealBlock>
          <ol className="relative mt-8 grid gap-8 md:grid-cols-4">
            <span className="absolute left-0 right-0 top-[0.55rem] hidden h-px bg-mk-line md:block" aria-hidden />
            {t.plan.map((s, i) => (
              <li key={s.title}>
                <RevealBlock delay={i * 110}>
                  <span className="relative block size-[1.1rem] rounded-full border-2 border-mk-bronze bg-mk-bg" aria-hidden />
                  <p className="mt-5 text-xs font-medium uppercase tracking-[0.16em] text-mk-bronze">{s.when}</p>
                  <h3 className="mk-serif mt-2 text-2xl">{s.title}</h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-mk-muted">{s.text}</p>
                </RevealBlock>
              </li>
            ))}
          </ol>
          <RevealBlock delay={100}>
            <p className="mt-12 max-w-2xl text-[13.5px] leading-relaxed text-mk-muted">{t.note}</p>
            <a href="#demo" className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-mk-ink px-7 text-[14.5px] font-semibold text-mk-bg transition hover:opacity-90">
              {t.cta}
              <ArrowUpRight className="size-4" aria-hidden />
            </a>
          </RevealBlock>
        </div>
      </div>
    </section>
  );
}

/** Trois exemples de contenus de réseaux sociaux (illustrations, pas de vrais comptes). */
function SocialMock({ t }: { t: Mk['growth']['mock'] }) {
  return (
    <figure className="relative mx-auto h-[620px] w-full max-w-[420px]" aria-label={t.examples}>
      <div aria-hidden>
        {/* Reel */}
        <div className="mk-float absolute left-0 top-2 h-[290px] w-[172px] -rotate-6 overflow-hidden rounded-3xl bg-gradient-to-b from-[#e4572e] to-[#9c2f14] shadow-2xl" style={{ animationDelay: '0s' }}>
          <ItemImage visual={{ kind: 'tacos', tone: '#E6B35E', n: 2 }} className="absolute inset-x-3 top-14 aspect-square rounded-full" art="bleed" />
          <span className="absolute left-1/2 top-[7.4rem] grid size-12 -translate-x-1/2 place-items-center rounded-full bg-white/90 text-[#9c2f14] shadow-lg">
            <Play className="ml-0.5 size-5 fill-current" aria-hidden />
          </span>
          <div className="absolute inset-x-0 top-0 flex items-center gap-2 p-3 text-white">
            <span className="grid size-6 place-items-center rounded-full bg-white text-black">
              <Mark className="h-3" />
            </span>
            <span className="text-[11px] font-semibold">{t.handle}</span>
          </div>
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-3 pt-10 text-white">
            <p className="text-[12px] font-semibold leading-tight">{t.reel}</p>
            <p className="mt-1 text-[10px] opacity-80">{t.reelCta}</p>
          </div>
        </div>

        {/* Story */}
        <div className="mk-float absolute right-0 top-8 h-[290px] w-[160px] rotate-3 overflow-hidden rounded-3xl bg-gradient-to-br from-[#2a2118] to-[#0e0d0c] p-4 text-white shadow-2xl ring-1 ring-white/10" style={{ animationDelay: '-2s' }}>
          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-full bg-white text-black">
              <Mark className="h-3" />
            </span>
            <span className="text-[11px] font-semibold">{t.handle}</span>
          </div>
          <p className="mk-serif mt-8 text-[1.55rem] leading-[1.05]">{t.story}</p>
          <ItemImage visual={{ kind: 'burger', tone: '#D99A4E', n: 2 }} className="mx-auto mt-4 size-20 rounded-full" art="bleed" />
          <span className="absolute inset-x-4 bottom-4 rounded-full bg-white py-2 text-center text-[12px] font-bold text-black">{t.storyBtn}</span>
        </div>

        {/* Publication */}
        <div className="mk-float absolute left-1/2 top-[318px] w-[240px] -translate-x-1/2 -rotate-2 overflow-hidden rounded-3xl border border-mk-line bg-mk-card shadow-2xl" style={{ animationDelay: '-4s' }}>
          <div className="flex items-center gap-2 px-3 py-2.5">
            <span className="grid size-7 place-items-center rounded-full bg-mk-ink text-mk-bg">
              <Mark className="h-3.5" />
            </span>
            <span className="text-[12px] font-semibold">{t.handle}</span>
          </div>
          <ItemImage visual={{ kind: 'dessert', tone: '#C58E55', variant: 'tiramisu' }} className="aspect-[2/1] w-full" art="bleed" />
          <div className="space-y-1.5 px-3 py-3">
            <div className="flex items-center gap-3 text-mk-ink">
              <Heart className="size-[18px]" aria-hidden />
              <MessageCircle className="size-[18px]" aria-hidden />
              <Send className="size-[18px]" aria-hidden />
            </div>
            <p className="text-[12px] font-semibold leading-tight">{t.post}</p>
            <p className="text-[11px] text-mk-muted">{t.postSub}</p>
          </div>
        </div>
      </div>
      <figcaption className="absolute bottom-0 left-1/2 w-max -translate-x-1/2 rounded-full border border-mk-line bg-mk-card px-4 py-2 text-xs text-mk-muted">{t.link}</figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ méthode */

export function Steps({ t }: { t: Mk['steps'] }) {
  return (
    <section id="methode" className="border-t border-mk-line py-24 md:py-32" aria-labelledby="steps-title">
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        <SectionHead id="steps-title" eyebrow={t.eyebrow} title={t.title} />
        <ol className="relative mt-16 grid gap-10 md:grid-cols-3 md:gap-8">
          <span className="absolute left-0 right-0 top-[1.4rem] hidden h-px bg-mk-line md:block" aria-hidden />
          {t.items.map((s, i) => (
            <li key={s.title}>
              <RevealBlock delay={i * 130}>
                <span className="relative grid size-11 place-items-center rounded-full border border-mk-ink/30 bg-mk-bg text-sm font-semibold tabular-nums">0{i + 1}</span>
                <h3 className="mk-serif mt-7 text-[1.9rem] leading-tight">{s.title}</h3>
                <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-mk-muted">{s.text}</p>
              </RevealBlock>
            </li>
          ))}
        </ol>
        <RevealBlock delay={120}>
          <p className="mt-14 text-[15px] text-mk-muted">
            {t.outro}{' '}
            <a href="#demo" className="font-semibold text-mk-ink underline decoration-mk-line underline-offset-4 hover:decoration-mk-ink">
              {t.outroLink}
            </a>
            .
          </p>
        </RevealBlock>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ preuve */

export function Proof({ t }: { t: Mk['proof'] }) {
  return (
    <section className="mk-dark py-24 md:py-32" aria-labelledby="proof-title">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 md:px-8 lg:grid-cols-[1fr_1.1fr] lg:items-center">
        <div>
          <SectionHead id="proof-title" eyebrow={t.eyebrow} title={t.title} />
          <RevealBlock delay={160}>
            <a
              href="https://www.wincomconsulting.com/"
              target="_blank"
              rel="noopener"
              className="mt-9 inline-flex items-center gap-2 text-[15px] font-semibold underline decoration-mk-line underline-offset-[6px] transition hover:decoration-mk-ink"
            >
              {t.cta}
              <ArrowUpRight className="size-4" aria-hidden />
            </a>
          </RevealBlock>
        </div>
        <RevealBlock delay={120}>
          <figure className="rounded-[2rem] border border-mk-line bg-mk-card p-8 md:p-11">
            <span className="mk-serif text-7xl leading-none text-mk-bronze" aria-hidden>
              “
            </span>
            <blockquote className="-mt-4 text-[17px] leading-relaxed text-mk-ink/90">{t.quote}</blockquote>
            <figcaption className="mt-8 flex items-center gap-4 border-t border-mk-line pt-6">
              <span className="grid size-12 place-items-center rounded-full bg-mk-ink font-semibold text-mk-bg">{t.name.slice(0, 1)}</span>
              <span className="leading-tight">
                <span className="block font-semibold">{t.name}</span>
                <span className="text-sm text-mk-muted">{t.role}</span>
              </span>
            </figcaption>
          </figure>
        </RevealBlock>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ tarif */

export function Pricing({ t }: { t: Mk['pricing'] }) {
  return (
    <section id="tarif" className="py-24 md:py-32" aria-labelledby="pricing-title">
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        <SectionHead id="pricing-title" eyebrow={t.eyebrow} title={t.title} />
        <RevealBlock delay={140}>
          <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-mk-muted">{t.intro}</p>
        </RevealBlock>
        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {t.cards.map((c, i) => (
            <RevealBlock key={c.title} delay={i * 100}>
              <div className="h-full rounded-[1.75rem] border border-mk-line bg-mk-card p-8">
                <p className="text-xs tabular-nums text-mk-muted">0{i + 1}</p>
                <h3 className="mk-serif mt-5 text-3xl">{c.title}</h3>
                <p className="mt-4 text-[14.5px] leading-relaxed text-mk-muted">{c.text}</p>
              </div>
            </RevealBlock>
          ))}
        </div>
        <RevealBlock delay={100}>
          <a href="#demo" className="mt-10 inline-flex h-14 items-center gap-3 rounded-full bg-mk-ink px-8 text-[15px] font-semibold text-mk-bg transition hover:opacity-90">
            {t.cta}
            <ArrowUpRight className="size-[18px]" aria-hidden />
          </a>
        </RevealBlock>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ pied de page */

export function Footer({ t }: { t: Mk['footer'] }) {
  return (
    <footer className="mk-dark border-t border-mk-line">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-16 md:grid-cols-[1.4fr_1fr_1fr] md:px-8">
        <div>
          <Logo byline={t.by} />
          <p className="mk-serif mt-6 max-w-xs text-2xl leading-snug text-mk-ink/90">
            <Rich text={t.tagline} />
          </p>
        </div>
        <nav aria-label={t.aria}>
          <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-mk-muted">{t.product}</p>
          <ul className="mt-5 space-y-3 text-[14.5px]">
            {t.links.map(([href, label]) => (
              <li key={href}>
                <a href={href} className="hover:text-mk-bronze">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-mk-muted">{t.company}</p>
          <ul className="mt-5 space-y-3 text-[14.5px]">
            <li>
              <a href="https://www.wincomconsulting.com/" target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 hover:text-mk-bronze">
                wincomconsulting.com <ArrowUpRight className="size-3.5" aria-hidden />
              </a>
            </li>
            <li>
              <Link href={t.legalPath} className="hover:text-mk-bronze">
                {t.legal}
              </Link>
            </li>
            <li>
              <Link href={t.privacyPath} className="hover:text-mk-bronze">
                {t.privacy}
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-mk-line">
        <p className="mx-auto max-w-6xl px-5 py-6 text-xs text-mk-muted md:px-8">{t.rights}</p>
      </div>
    </footer>
  );
}
