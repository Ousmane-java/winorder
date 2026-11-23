import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { fontVariables } from '@/lib/fonts';
import { adminStyle } from '@/lib/admin-theme';
import '../globals.css';

/** Espace privé : ces pages dépendent de la session, elles n'ont pas à être « instantanées ». */
export const instant = false;

export const metadata: Metadata = {
  title: { default: 'Winorder', template: '%s · Winorder' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#F4F5F7',
};

/** Layout racine de l'espace privé : connexion, admin, écran de service. */
export default function AppRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" className={fontVariables} data-scroll-behavior="smooth">
      <body style={adminStyle} className="min-h-dvh">
        {children}
      </body>
    </html>
  );
}
