'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { scrollTopIfHere } from '@/lib/scroll-top';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Menu, Moon, Sun, X } from 'lucide-react';
import type { Mk, MkLocale } from '@/lib/marketing/dictionary';
import { cn } from '@/lib/utils';
import { Logo } from './brand';

/** Page équivalente dans l'autre langue (pour le sélecteur FR / EN). */
const PAIRS: [string, string][] = [
  ['/', '/en'],
  ['/mentions-legales', '/en/legal-notice'],
  ['/confidentialite', '/en/privacy'],
];

function otherLangPath(pathname: string): string {
  const clean = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  for (const [fr, en] of PAIRS) {
    if (clean === fr) return en;
    if (clean === en) return fr;
  }
  return clean.startsWith('/en') ? '/' : '/en';
}

/** Menu flottant en pilule (comme sur wincomconsulting.com) + barre de progression de lecture. */
export function Nav({ lang, t }: { lang: MkLocale; t: Mk['nav'] }) {
  const pathname = usePathname();
  const home = lang === 'en' ? '/en' : '/';
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- thème lu une fois au montage (posé avant l'affichage par le script du layout)
    setDark(document.documentElement.dataset.theme === 'dark');
    const bar = document.getElementById('mk-progress');
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar && max > 0) bar.style.transform = `scaleX(${Math.min(1, window.scrollY / max)})`;
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const els = t.links.map((l) => document.getElementById(l.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: '-35% 0px -55% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [t.links]);

  const chooseLang = () => {
    const next = lang === 'en' ? 'fr' : 'en';
    document.cookie = `wo-lang=${next}; path=/; max-age=31536000; samesite=lax`;
  };

  const toggleTheme = () => {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('wo-theme', next);
    } catch {
      /* stockage indisponible : le thème reste valable pour cette visite */
    }
    setDark(!dark);
  };

  return (
    <>
      <div className="fixed inset-x-0 top-0 z-[60] h-[3px]" aria-hidden>
        <div id="mk-progress" className="h-full origin-left scale-x-0 bg-mk-bronze" />
      </div>
      <header className="fixed inset-x-0 top-3 z-50 px-3 md:top-4">
        <nav
          aria-label={t.aria}
          className={cn(
            'mx-auto flex max-w-5xl items-center justify-between gap-2 rounded-full border border-mk-line bg-mk-card/85 py-2 pl-5 pr-2 shadow-[0_8px_30px_-12px_rgba(0,0,0,0.25)] backdrop-blur-xl transition-all duration-500',
            scrolled ? 'max-w-4xl' : 'max-w-5xl',
          )}
        >
          <Link href={home} aria-label={t.home} onClick={(e) => (setOpen(false), scrollTopIfHere(e, pathname, home))} className="shrink-0">
            <Logo />
          </Link>
          <ul className="hidden items-center gap-0.5 xl:flex">
            {t.links.map((l) => (
              <li key={l.id}>
                <a
                  href={`#${l.id}`}
                  className={cn(
                    'whitespace-nowrap rounded-full px-3 py-2 text-[13.5px] font-medium transition',
                    active === l.id ? 'bg-mk-ink/[0.07] text-mk-ink' : 'text-mk-muted hover:text-mk-ink',
                  )}
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={dark ? t.toLight : t.toDark}
              className="grid size-10 place-items-center rounded-full text-mk-ink transition hover:bg-mk-ink/[0.07]"
            >
              {dark ? <Sun className="size-[18px]" aria-hidden /> : <Moon className="size-[18px]" aria-hidden />}
            </button>
            <Link
              href={otherLangPath(pathname)}
              onClick={chooseLang}
              hrefLang={lang === 'en' ? 'fr' : 'en'}
              lang={lang === 'en' ? 'fr' : 'en'}
              aria-label={t.otherLangLabel}
              className="grid h-10 min-w-10 place-items-center rounded-full px-2 text-[13px] font-bold tracking-wide text-mk-ink transition hover:bg-mk-ink/[0.07]"
            >
              {t.otherLang}
            </Link>
            <a
              href="#demo"
              className="hidden h-10 items-center gap-1.5 whitespace-nowrap rounded-full bg-mk-ink px-5 text-[13.5px] font-semibold text-mk-bg transition hover:opacity-85 sm:inline-flex"
            >
              {t.demo}
              <ArrowUpRight className="size-4" aria-hidden />
            </a>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls="mk-menu"
              aria-label={t.menu}
              className="grid size-10 place-items-center rounded-full bg-mk-ink/[0.07] xl:hidden"
            >
              {open ? <X className="size-[18px]" aria-hidden /> : <Menu className="size-[18px]" aria-hidden />}
            </button>
          </div>
        </nav>

        {open && (
          <div id="mk-menu" className="anim-sheet mx-auto mt-2 max-w-md rounded-3xl border border-mk-line bg-mk-card/95 p-3 shadow-xl backdrop-blur-xl xl:hidden">
            <ul>
              {t.links.map((l) => (
                <li key={l.id}>
                  <a href={`#${l.id}`} onClick={() => setOpen(false)} className="block rounded-2xl px-4 py-3 text-base font-medium hover:bg-mk-ink/[0.06]">
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
            <a href="#demo" onClick={() => setOpen(false)} className="mt-2 flex h-12 items-center justify-center gap-2 rounded-full bg-mk-ink text-[15px] font-semibold text-mk-bg">
              {t.demo}
              <ArrowUpRight className="size-4" aria-hidden />
            </a>
          </div>
        )}
      </header>
    </>
  );
}
