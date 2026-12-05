/**
 * Contrastes WCAG 2.x (niveau AA) : fonctions pures, utilisables côté serveur et navigateur.
 * Texte normal : 4,5:1 · grand texte et éléments d'interface : 3:1.
 */

export const AA_TEXT = 4.5;
export const AA_LARGE = 3;

const HEX = /^#[0-9a-fA-F]{6}$/;

export function isHex(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value);
}

type Rgb = [number, number, number];

export function toRgb(hex: string): Rgb {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

export function toHex([r, g, b]: Rgb): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Rapport de contraste entre deux couleurs #RRGGBB (de 1 à 21). */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export function passesAA(foreground: string, background: string, large = false): boolean {
  return contrastRatio(foreground, background) >= (large ? AA_LARGE : AA_TEXT);
}

/** Noir ou blanc : celui qui se lit le mieux sur ce fond (toujours ≥ 4,5:1 sauf cas extrême, jamais moins de 4,58:1). */
export function readableOn(background: string): string {
  return contrastRatio('#FFFFFF', background) >= contrastRatio('#000000', background) ? '#FFFFFF' : '#000000';
}

function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = toRgb(a);
  const [br, bg, bb] = toRgb(b);
  return toHex([ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t]);
}

/**
 * Version de la couleur d'accent utilisable COMME TEXTE (prix, liens, étiquettes) sur ces fonds :
 * on la rapproche du texte principal jusqu'à atteindre 4,5:1 sur tous les fonds donnés.
 * Une couleur déjà lisible est renvoyée telle quelle.
 */
export function accentInk(accent: string, text: string, backgrounds: string[]): string {
  const ok = (c: string) => backgrounds.every((bg) => contrastRatio(c, bg) >= AA_TEXT);
  if (ok(accent)) return accent;
  for (let i = 1; i <= 20; i++) {
    const c = mix(accent, text, i / 20);
    if (ok(c)) return c;
  }
  return text;
}

export type ContrastIssue = { id: string; level: 'error' | 'warning'; ratio: number; needed: number };

/**
 * Contrôle d'une palette. `error` = illisible (le texte principal ou secondaire sur le fond) ;
 * `warning` = lisible grâce à une correction automatique (accent comme texte, bouton peu visible sur le fond).
 */
export function checkPalette(colors: { bg: string; surface: string; text: string; muted: string; accent: string; accentText: string }): ContrastIssue[] {
  const out: ContrastIssue[] = [];
  const push = (id: string, level: 'error' | 'warning', ratio: number, needed: number) => {
    if (ratio < needed) out.push({ id, level, ratio: Math.round(ratio * 100) / 100, needed });
  };
  push('text-bg', 'error', contrastRatio(colors.text, colors.bg), AA_TEXT);
  push('text-surface', 'error', contrastRatio(colors.text, colors.surface), AA_TEXT);
  push('muted-bg', 'error', contrastRatio(colors.muted, colors.bg), AA_TEXT);
  push('muted-surface', 'error', contrastRatio(colors.muted, colors.surface), AA_TEXT);
  push('accenttext-accent', 'error', contrastRatio(colors.accentText, colors.accent), AA_TEXT);
  push('accent-bg', 'warning', contrastRatio(colors.accent, colors.bg), AA_LARGE);
  push('accent-text', 'warning', Math.min(contrastRatio(colors.accent, colors.bg), contrastRatio(colors.accent, colors.surface)), AA_TEXT);
  return out;
}
