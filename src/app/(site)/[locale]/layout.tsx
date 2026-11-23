import type { Viewport } from 'next';
import { fontVariables } from '@/lib/fonts';
import { DEFAULT_THEME, themeToStyle } from '@/lib/theme';
import { isLocale, locales } from '@/i18n/config';
import '../../globals.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

/** Layout racine du site public : la langue vient de l'adresse (/fr, /en). */
export default async function SiteRootLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  const lang = isLocale(locale) ? locale : 'fr';
  return (
    <html lang={lang} className={fontVariables} data-scroll-behavior="smooth">
      <body style={themeToStyle(DEFAULT_THEME)} className="min-h-dvh">
        {children}
      </body>
    </html>
  );
}
