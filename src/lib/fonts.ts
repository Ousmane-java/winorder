import {
  Bebas_Neue,
  DM_Sans,
  Fraunces,
  IBM_Plex_Sans,
  Playfair_Display,
  Space_Grotesk,
} from 'next/font/google';

const fraunces = Fraunces({ subsets: ['latin'], variable: '--font-fraunces', display: 'swap' });
const playfair = Playfair_Display({ subsets: ['latin'], variable: '--font-playfair', display: 'swap' });
const bebas = Bebas_Neue({ subsets: ['latin'], weight: '400', variable: '--font-bebas', display: 'swap' });
const spacegrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-spacegrotesk', display: 'swap' });
const dmsans = DM_Sans({ subsets: ['latin'], variable: '--font-dmsans', display: 'swap' });
const plexsans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plexsans',
  display: 'swap',
});

/** Toutes les polices disponibles, exposées en variables CSS (--font-xxx). */
export const fontVariables = [
  fraunces.variable,
  playfair.variable,
  bebas.variable,
  spacegrotesk.variable,
  dmsans.variable,
  plexsans.variable,
].join(' ');
