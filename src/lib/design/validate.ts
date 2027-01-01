import { z } from 'zod';
import { checkPalette, isHex, readableOn } from './contrast';
import { findFontPair, isSelectableTemplate, isTemplateKey, TEMPLATES, type TemplateKey } from './templates';
import { parseTheme, TONES, type Theme } from '../theme';

/**
 * Validation CÔTÉ SERVEUR de l'apparence envoyée par l'admin : le navigateur n'est jamais cru.
 *  - gabarit : liste blanche (et construit) ;
 *  - polices : uniquement un couple de la liste testée ;
 *  - couleurs : #RRGGBB, palette lisible (contraste AA du texte) ;
 *  - médias : uniquement le stockage du snack (vérifié par `isOwnMedia`).
 * Fichier pur (sans accès base) : testé par scripts/check-design.ts.
 */

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Couleur invalide.');
const url = z.string().max(600).nullable();

const input = z.object({
  template: z.string().max(40),
  theme: z.object({
    colors: z.object({ bg: color, surface: color, text: color, muted: color, line: color, accent: color }),
    fonts: z.object({ heading: z.string().max(30), body: z.string().max(30) }),
    logoUrl: url,
    heroImageUrl: url,
    heroVideoUrl: url,
    tone: z.enum(TONES),
  }),
});

export type DesignInput = z.input<typeof input>;
export type DesignResult = { ok: true; template: TemplateKey; theme: Theme; warnings: string[] } | { ok: false; error: string };

const MESSAGES: Record<string, string> = {
  'text-bg': 'Le texte principal n’est pas assez lisible sur le fond (contraste minimum 4,5).',
  'text-surface': 'Le texte principal n’est pas assez lisible sur les cartes (contraste minimum 4,5).',
  'muted-bg': 'Le texte secondaire (descriptions) n’est pas assez lisible sur le fond (contraste minimum 4,5).',
  'muted-surface': 'Le texte secondaire (descriptions) n’est pas assez lisible sur les cartes (contraste minimum 4,5).',
  'accenttext-accent': 'Le texte des boutons n’est pas assez lisible sur la couleur principale.',
};

export function validateDesign(raw: unknown, isOwnMedia: (url: string | null) => boolean): DesignResult {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'Apparence invalide : vérifiez les couleurs et les polices.' };
  const v = parsed.data;

  if (!isTemplateKey(v.template)) return { ok: false, error: 'Gabarit inconnu.' };
  const key: TemplateKey = v.template;
  if (!isSelectableTemplate(key)) return { ok: false, error: `Le gabarit « ${TEMPLATES[key].label} » arrive bientôt : il n’est pas encore disponible.` };

  const pair = findFontPair(v.theme.fonts.heading, v.theme.fonts.body);
  if (!pair) return { ok: false, error: 'Ce couple de polices n’est pas proposé. Choisissez-en un dans la liste.' };

  for (const u of [v.theme.logoUrl, v.theme.heroImageUrl, v.theme.heroVideoUrl]) {
    if (u && (!/^https?:\/\//.test(u) || !isOwnMedia(u))) return { ok: false, error: 'Média non valide : envoyez-le depuis cette page.' };
  }

  const c = v.theme.colors;
  const colors = { ...c, accentText: readableOn(c.accent) };
  const issues = checkPalette(colors);
  const blocking = issues.find((i) => i.level === 'error');
  if (blocking) return { ok: false, error: MESSAGES[blocking.id] ?? 'Palette de couleurs illisible.' };
  const warnings = issues.filter((i) => i.level === 'warning').map((i) => i.id);

  const theme = parseTheme({
    colors,
    fonts: { heading: pair.heading, body: pair.body },
    headingUpper: pair.upper,
    logoUrl: v.theme.logoUrl,
    heroImageUrl: v.theme.heroImageUrl,
    heroVideoUrl: v.theme.heroVideoUrl,
    tone: v.theme.tone,
  });
  if (!isHex(theme.colors.accent)) return { ok: false, error: 'Couleur principale invalide.' };
  return { ok: true, template: key, theme, warnings };
}
