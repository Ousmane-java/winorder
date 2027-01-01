import type { CSSProperties } from 'react';

import { accentInk, contrastRatio, isHex, readableOn as readableOnColor } from './design/contrast';
import { FONT_KEYS, FONT_LABELS, FONT_PAIRS, SINGLE_WEIGHT_FONTS, templateTokens, type FontKey, type TemplateKey } from './design/templates';

export { FONT_KEYS, FONT_LABELS, FONT_PAIRS };
export type { FontKey };

const FONT_VARS: Record<FontKey, string> = {
  sora: 'var(--font-sora)',
  manrope: 'var(--font-manrope)',
  inter: 'var(--font-inter-site)',
  dmsans: 'var(--font-dmsans)',
  spacegrotesk: 'var(--font-spacegrotesk)',
  plexsans: 'var(--font-plexsans)',
  fraunces: 'var(--font-fraunces)',
  playfair: 'var(--font-playfair)',
  lora: 'var(--font-lora)',
  bebas: 'var(--font-bebas)',
};

export type ThemeColors = {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  line: string;
  accent: string;
  accentText: string;
};

/** Ton des textes du snack : sert à proposer des textes d'accueil adaptés (voir TONE_SUGGESTIONS). */
export const TONES = ['friendly', 'punchy', 'refined'] as const;
export type Tone = (typeof TONES)[number];

export type Theme = {
  colors: ThemeColors;
  fonts: { heading: FontKey; body: FontKey };
  headingUpper: boolean;
  /** anciens réglages de forme : désormais décidés par le gabarit, conservés pour compatibilité */
  btnStyle: 'square' | 'round' | 'pill';
  radius: number;
  borderW: number;
  heroVariant: 'poster' | 'split' | 'center';
  menuVariant: 'grid' | 'list';
  logoUrl: string | null;
  heroImageUrl: string | null;
  /** vidéo de couverture (courte, sans son, en boucle) ; l'image sert d'affiche et de repli */
  heroVideoUrl: string | null;
  tone: Tone;
};

export const DEFAULT_THEME: Theme = {
  colors: {
    bg: '#F6F6F3',
    surface: '#FFFFFF',
    text: '#14201A',
    muted: '#5A665F',
    line: '#E3E6E0',
    accent: '#0E7C4A',
    accentText: '#FFFFFF',
  },
  fonts: { heading: 'fraunces', body: 'dmsans' },
  headingUpper: false,
  btnStyle: 'round',
  radius: 18,
  borderW: 1,
  heroVariant: 'poster',
  menuVariant: 'grid',
  logoUrl: null,
  heroImageUrl: null,
  heroVideoUrl: null,
  tone: 'friendly',
};

/** Ambiances prêtes à l'emploi (fonds, textes, lignes) — l'accent se règle à part. Toutes passent le contraste AA. */
export const MODES: Record<string, Pick<ThemeColors, 'bg' | 'surface' | 'text' | 'muted' | 'line'>> = {
  stone: { bg: '#F6F6F3', surface: '#FFFFFF', text: '#14201A', muted: '#5A665F', line: '#E3E6E0' },
  cream: { bg: '#FFF3E0', surface: '#FFFFFF', text: '#2A1A0E', muted: '#6B5239', line: '#E8D3B5' },
  white: { bg: '#FFFFFF', surface: '#F6F6F4', text: '#1B1B1B', muted: '#5F5F5F', line: '#E4E4E0' },
  rose: { bg: '#FFF5F7', surface: '#FFFFFF', text: '#4A2B35', muted: '#7C5967', line: '#F3D9E1' },
  mint: { bg: '#F1F8F3', surface: '#FFFFFF', text: '#1F3A2A', muted: '#4F6C5C', line: '#D3E6DA' },
  night: { bg: '#14110F', surface: '#1F1A17', text: '#F4EDE4', muted: '#B3A698', line: '#3A322C' },
  ink: { bg: '#0F1722', surface: '#172233', text: '#EAF0F8', muted: '#9DADC2', line: '#26354A' },
};

/** Textes d'accueil suggérés selon le ton choisi (le gérant les adapte ensuite). */
export const TONE_SUGGESTIONS: Record<Tone, { label: string; eyebrow: string; subtitle: string }> = {
  friendly: { label: 'Chaleureux', eyebrow: 'Fait maison, tous les jours', subtitle: 'Des recettes généreuses préparées à la commande. Choisissez, on s’occupe du reste.' },
  punchy: { label: 'Direct', eyebrow: 'Commandez. Récupérez. Savourez.', subtitle: 'Gros goût, zéro attente. Composez votre menu en 30 secondes.' },
  refined: { label: 'Soigné', eyebrow: 'Une cuisine de caractère', subtitle: 'Des produits choisis avec soin, préparés devant vous. Commandez en ligne, retirez sur place.' },
};

function hex(value: unknown, fallback: string): string {
  return isHex(value) ? value.toUpperCase() : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function num(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value || value.length > 600) return null;
  return /^https?:\/\//.test(value) ? value : null;
}

/**
 * Lit le thème stocké en base. Tout est validé (couleurs en #RRGGBB, polices dans une liste,
 * nombres bornés) car ces valeurs finissent dans le CSS : aucune injection possible.
 * Le texte du bouton (`accentText`) est TOUJOURS recalculé : il est lisible quelle que soit la couleur d'accent.
 */
export function parseTheme(raw: unknown): Theme {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const c = (r.colors && typeof r.colors === 'object' ? r.colors : {}) as Record<string, unknown>;
  const f = (r.fonts && typeof r.fonts === 'object' ? r.fonts : {}) as Record<string, unknown>;
  const d = DEFAULT_THEME;
  const accent = hex(c.accent, d.colors.accent);
  return {
    colors: {
      bg: hex(c.bg, d.colors.bg),
      surface: hex(c.surface, d.colors.surface),
      text: hex(c.text, d.colors.text),
      muted: hex(c.muted, d.colors.muted),
      line: hex(c.line, d.colors.line),
      accent,
      accentText: readableOnColor(accent),
    },
    fonts: {
      heading: oneOf(f.heading, FONT_KEYS, d.fonts.heading),
      body: oneOf(f.body, FONT_KEYS, d.fonts.body),
    },
    headingUpper: typeof r.headingUpper === 'boolean' ? r.headingUpper : d.headingUpper,
    btnStyle: oneOf(r.btnStyle, ['square', 'round', 'pill'] as const, d.btnStyle),
    radius: num(r.radius, 0, 32, d.radius),
    borderW: num(r.borderW, 1, 3, d.borderW),
    heroVariant: oneOf(r.heroVariant, ['poster', 'split', 'center'] as const, d.heroVariant),
    menuVariant: oneOf(r.menuVariant, ['grid', 'list'] as const, d.menuVariant),
    logoUrl: safeUrl(r.logoUrl),
    heroImageUrl: safeUrl(r.heroImageUrl),
    heroVideoUrl: safeUrl(r.heroVideoUrl),
    tone: oneOf(r.tone, TONES, d.tone),
  };
}

/** Texte lisible (noir ou blanc) sur un fond donné. */
export const readableOn = readableOnColor;

/**
 * Variables CSS appliquées sur la page d'un snack : le KIT DE MARQUE (couleurs, polices) + les TOKENS du gabarit
 * (rayons, ombres, titres). Sans gabarit (admin, écran de service), les anciens réglages de forme du thème s'appliquent.
 */
export function themeToStyle(theme: Theme, template?: TemplateKey | string | null): CSSProperties {
  const tokens = template === undefined ? null : templateTokens(template);
  const btnRadius = tokens ? tokens.btnRadius : theme.btnStyle === 'pill' ? 999 : theme.btnStyle === 'round' ? 10 : 0;
  const radius = tokens ? tokens.radius : theme.radius;
  const singleWeight = SINGLE_WEIGHT_FONTS.includes(theme.fonts.heading);
  const headingWeight = singleWeight ? 400 : (tokens?.headingWeight ?? 700);
  const { colors } = theme;
  const vars: Record<string, string> = {
    '--c-bg': colors.bg,
    '--c-surface': colors.surface,
    '--c-text': colors.text,
    '--c-muted': colors.muted,
    '--c-line': colors.line,
    '--c-accent': colors.accent,
    '--c-accent-text': colors.accentText,
    '--c-accent-ink': accentInk(colors.accent, colors.text, [colors.bg, colors.surface]),
    '--c-accent-soft': `${colors.accent}1F`,
    // couleur de marque très foncée : voile des photos, appel final, pied de page (le texte blanc y est toujours lisible)
    '--c-deep': `color-mix(in srgb, ${colors.accent} 20%, #0d0b0a)`,
    // l'accent éclairci : mot en italique du grand titre, sur fond sombre
    '--c-accent-light': `color-mix(in srgb, ${colors.accent} 38%, #ffffff)`,
    '--f-heading': FONT_VARS[theme.fonts.heading],
    '--f-body': FONT_VARS[theme.fonts.body],
    '--radius': `${radius}px`,
    '--r-sheet': `${tokens ? tokens.radiusLg : Math.round(radius * 1.5)}px`,
    '--btn-radius': `${btnRadius}px`,
    '--border-w': `${tokens ? tokens.borderW : theme.borderW}px`,
    '--sh-card': tokens ? tokens.shadowCard : 'none',
    '--sh-pop': tokens ? tokens.shadowPop : '0 12px 30px rgb(0 0 0 / 0.2)',
    '--heading-transform': theme.headingUpper ? 'uppercase' : 'none',
    '--heading-weight': String(headingWeight),
    '--heading-tracking': theme.headingUpper ? '0.02em' : (tokens?.headingTracking ?? '0'),
  };
  return vars as CSSProperties;
}

/** Contraste d'un texte sur un fond (arrondi à 0,1) : pratique pour l'affichage dans l'admin. */
export function contrastLabel(a: string, b: string): string {
  return contrastRatio(a, b).toFixed(1).replace('.', ',');
}

export const THEME_PRESETS: Record<string, Partial<Theme> & { colors: ThemeColors }> = {
  snack: { ...DEFAULT_THEME },
  sweet: {
    ...DEFAULT_THEME,
    colors: { ...MODES.rose!, accent: '#B83A66', accentText: '#FFFFFF' },
    fonts: { heading: 'playfair', body: 'dmsans' },
    headingUpper: false,
  },
  grill: {
    ...DEFAULT_THEME,
    colors: { ...MODES.night!, accent: '#F5B301', accentText: '#14110F' },
    fonts: { heading: 'bebas', body: 'dmsans' },
    headingUpper: true,
  },
};
