import type { Metadata, Viewport } from 'next';
import { Inter, Instrument_Serif } from 'next/font/google';
import { MK, type MkLocale } from '@/lib/marketing/dictionary';
import { Nav } from './nav';
import { Reveal } from './reveal';
import '../../app/globals.css';

const instrument = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], variable: '--font-instrument', display: 'swap' });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3210';

export const marketingViewport: Viewport = { themeColor: '#f2efe9' };

export function marketingMetadata(lang: MkLocale): Metadata {
  const t = MK[lang].meta;
  return {
    metadataBase: new URL(siteUrl),
    title: { default: t.title, template: '%s · Winorder by Wincom' },
    description: t.description,
    openGraph: { type: 'website', siteName: 'Winorder by Wincom', locale: t.locale, title: t.ogTitle, description: t.ogDescription },
    twitter: { card: 'summary_large_image' },
  };
}

/** Applique le thème choisi AVANT l'affichage (évite un flash clair/sombre). */
const themeScript = `try{var t=localStorage.getItem('wo-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch(e){}`;

/** Page HTML commune au site marketing, en français (`/`) et en anglais (`/en`). */
export function MarketingRoot({ lang, children }: { lang: MkLocale; children: React.ReactNode }) {
  return (
    <html lang={MK[lang].htmlLang} className={`${instrument.variable} ${inter.variable}`} suppressHydrationWarning>
      {/* eslint-disable-next-line @next/next/no-head-element -- layout racine de l'App Router : <head> est autorisé ici */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <noscript>
          <style>{'.mk-reveal{opacity:1!important;transform:none!important}'}</style>
        </noscript>
      </head>
      <body className="mk min-h-dvh antialiased">
        <Nav lang={lang} t={MK[lang].nav} />
        {children}
        <Reveal />
      </body>
    </html>
  );
}
