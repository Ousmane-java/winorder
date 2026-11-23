import type { CSSProperties } from 'react';

export const FONT_KEYS = ['fraunces', 'playfair', 'bebas', 'spacegrotesk', 'dmsans', 'plexsans'] as const;
export type FontKey = (typeof FONT_KEYS)[number];

export const FONT_LABELS: Record<FontKey, string> = {
  fraunces: 'Fraunces',
  playfair: 'Playfair Display',
  bebas: 'Bebas Neue',
  spacegrotesk: 'Space Grotesk',
  dmsans: 'DM Sans',
  plexsans: 'IBM Plex Sans',
};

const FONT_VARS: Record<FontKey, string> = {
  fraunces: 'var(--font-fraunces)',
  playfair: 'var(--font-playfair)',
  bebas: 'var(--font-bebas)',
  spacegrotesk: 'var(--font-spacegrotesk)',
  dmsans: 'var(--font-dmsans)',
  plexsans: 'var(--font-plexsans)',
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

export type Theme = {
  colors: ThemeColors;
  fonts: { heading: FontKey; body: FontKey };
  headingUpper: boolean;
  btnStyle: 'square' | 'round' | 'pill';
  radius: number;
  borderW: number;
  heroVariant: 'poster' | 'split' | 'center';
  menuVariant: 'grid' | 'list';
  logoUrl: string | null;
  heroImageUrl: string | null;
};

export const DEFAULT_THEME: Theme = {
  colors: {
    bg: '#FFF3E0',
    surface: '#FFFFFF',
    text: '#2A1A0E',
    muted: '#7A6048',
    line: '#E8D3B5',
    accent: '#D9381E',
    accentText: '#FFFFFF',
  },
  fonts: { heading: 'bebas', body: 'dmsans' },
  headingUpper: true,
  btnStyle: 'square',
  radius: 6,
  borderW: 1,
  heroVariant: 'poster',
  menuVariant: 'grid',
  logoUrl: null,
  heroImageUrl: null,
};

/** Ambiances prêtes à l'emploi (fonds, textes, lignes) — l'accent se règle à part. */
export const MODES: Record<string, Pick<ThemeColors, 'bg' | 'surface' | 'text' | 'muted' | 'line'>> = {
  cream: { bg: '#FFF3E0', surface: '#FFFFFF', text: '#2A1A0E', muted: '#7A6048', line: '#E8D3B5' },
  white: { bg: '#FFFFFF', surface: '#F6F6F4', text: '#1B1B1B', muted: '#6B6B6B', line: '#E4E4E0' },
  rose: { bg: '#FFF5F7', surface: '#FFFFFF', text: '#4A2B35', muted: '#8C6A76', line: '#F3D9E1' },
  mint: { bg: '#F1F8F3', surface: '#FFFFFF', text: '#1F3A2A', muted: '#5C7A68', line: '#D3E6DA' },
  night: { bg: '#14110F', surface: '#1F1A17', text: '#F4EDE4', muted: '#A89B8C', line: '#3A322C' },
  ink: { bg: '#0F1722', surface: '#172233', text: '#EAF0F8', muted: '#93A3B8', line: '#26354A' },
};

export const FONT_PAIRS: { key: string; label: string; heading: FontKey; body: FontKey; upper: boolean }[] = [
  { key: 'urban', label: 'Urbain', heading: 'bebas', body: 'dmsans', upper: true },
  { key: 'elegant', label: 'Élégant', heading: 'playfair', body: 'dmsans', upper: false },
  { key: 'modern', label: 'Moderne', heading: 'spacegrotesk', body: 'spacegrotesk', upper: true },
  { key: 'warm', label: 'Chaleureux', heading: 'fraunces', body: 'plexsans', upper: false },
];

const HEX = /^#[0-9a-fA-F]{6}$/;

function hex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX.test(value) ? value : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function num(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  return /^https?:\/\//.test(value) ? value : null;
}

/**
 * Lit le thème stocké en base. Tout est validé (couleurs en #RRGGBB, polices dans une liste,
 * nombres bornés) car ces valeurs finissent dans le CSS : aucune injection possible.
 */
export function parseTheme(raw: unknown): Theme {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const c = (r.colors && typeof r.colors === 'object' ? r.colors : {}) as Record<string, unknown>;
  const f = (r.fonts && typeof r.fonts === 'object' ? r.fonts : {}) as Record<string, unknown>;
  const d = DEFAULT_THEME;
  return {
    colors: {
      bg: hex(c.bg, d.colors.bg),
      surface: hex(c.surface, d.colors.surface),
      text: hex(c.text, d.colors.text),
      muted: hex(c.muted, d.colors.muted),
      line: hex(c.line, d.colors.line),
      accent: hex(c.accent, d.colors.accent),
      accentText: hex(c.accentText, d.colors.accentText),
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
  };
}

/** Texte lisible (noir ou blanc) sur un fond donné. */
export function readableOn(background: string): string {
  const r = parseInt(background.slice(1, 3), 16);
  const g = parseInt(background.slice(3, 5), 16);
  const b = parseInt(background.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#14110F' : '#FFFFFF';
}

/** Variables CSS appliquées sur la page d'un snack : c'est tout ce qui change d'un site à l'autre. */
export function themeToStyle(theme: Theme): CSSProperties {
  const btnRadius = theme.btnStyle === 'pill' ? 999 : theme.btnStyle === 'round' ? 10 : 0;
  const headingWeight = theme.fonts.heading === 'bebas' ? 400 : 700;
  const vars: Record<string, string> = {
    '--c-bg': theme.colors.bg,
    '--c-surface': theme.colors.surface,
    '--c-text': theme.colors.text,
    '--c-muted': theme.colors.muted,
    '--c-line': theme.colors.line,
    '--c-accent': theme.colors.accent,
    '--c-accent-text': theme.colors.accentText,
    '--c-accent-soft': `${theme.colors.accent}1F`,
    '--f-heading': FONT_VARS[theme.fonts.heading],
    '--f-body': FONT_VARS[theme.fonts.body],
    '--radius': `${theme.radius}px`,
    '--btn-radius': `${btnRadius}px`,
    '--border-w': `${theme.borderW}px`,
    '--heading-transform': theme.headingUpper ? 'uppercase' : 'none',
    '--heading-weight': String(headingWeight),
    '--heading-tracking': theme.headingUpper ? '0.02em' : '0',
  };
  return vars as CSSProperties;
}

export const THEME_PRESETS: Record<string, Partial<Theme> & { colors: ThemeColors }> = {
  snack: { ...DEFAULT_THEME },
  sweet: {
    ...DEFAULT_THEME,
    colors: { ...MODES.rose!, accent: '#D4608A', accentText: '#FFFFFF' },
    fonts: { heading: 'playfair', body: 'dmsans' },
    headingUpper: false,
    btnStyle: 'pill',
    radius: 28,
    heroVariant: 'split',
  },
  grill: {
    ...DEFAULT_THEME,
    colors: { ...MODES.night!, accent: '#F5B301', accentText: '#14110F' },
    fonts: { heading: 'spacegrotesk', body: 'spacegrotesk' },
    headingUpper: true,
    btnStyle: 'square',
    radius: 0,
    heroVariant: 'center',
    menuVariant: 'list',
  },
};
