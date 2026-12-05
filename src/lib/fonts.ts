import {
  Bebas_Neue,
  DM_Sans,
  Fraunces,
  IBM_Plex_Sans,
  Inter,
  Lora,
  Manrope,
  Playfair_Display,
  Sora,
  Space_Grotesk,
} from 'next/font/google';

/**
 * Polices des sites de snacks. Elles sont TOUTES déclarées (le snack choisit son couple dans l'admin) mais :
 *  - `display: 'swap'` : le texte s'affiche tout de suite avec une police de secours ajustée (pas de décalage de page) ;
 *  - seules Fraunces et DM Sans (couple « Maison » par défaut) sont préchargées ; les autres ne sont téléchargées
 *    par le navigateur que si la page les utilise réellement.
 * La liste des clés autorisées est dans src/lib/design/templates.ts (FONT_KEYS) : les deux doivent rester identiques
 * (scripts/check-design.ts le vérifie).
 */
const sora = Sora({ subsets: ['latin'], variable: '--font-sora', display: 'swap', weight: ['500', '600', '700', '800'], preload: false });
const dmsans = DM_Sans({ subsets: ['latin'], variable: '--font-dmsans', display: 'swap' });
const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap', preload: false });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter-site', display: 'swap', preload: false });
const spacegrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-spacegrotesk', display: 'swap', preload: false });
const plexsans = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-plexsans', display: 'swap', preload: false });
// Les titres à empattements ont une vraie italique (le mot de couleur du grand titre) : jamais d'italique « fabriquée » par le navigateur.
// Fraunces : axe « opsz » (dessin adapté à la taille) pour que les très gros titres restent fins et élégants.
const fraunces = Fraunces({ subsets: ['latin'], variable: '--font-fraunces', display: 'swap', style: ['normal', 'italic'], axes: ['opsz'] });
const playfair = Playfair_Display({ subsets: ['latin'], variable: '--font-playfair', display: 'swap', style: ['normal', 'italic'], preload: false });
const lora = Lora({ subsets: ['latin'], variable: '--font-lora', display: 'swap', style: ['normal', 'italic'], preload: false });
const bebas = Bebas_Neue({ subsets: ['latin'], weight: '400', variable: '--font-bebas', display: 'swap', preload: false });

/** Variables CSS (--font-xxx) de toutes les polices, à poser sur <html>. */
export const fontVariables = [
  sora.variable,
  dmsans.variable,
  manrope.variable,
  inter.variable,
  spacegrotesk.variable,
  plexsans.variable,
  fraunces.variable,
  playfair.variable,
  lora.variable,
  bebas.variable,
].join(' ');
