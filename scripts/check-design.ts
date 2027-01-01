/**
 * Vérifications du design des sites (gabarits, kit de marque, conformité visible) : fonctions pures, aucune base de données.
 * Lancer : npx tsx --conditions=react-server --env-file=.env.local scripts/check-design.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALLERGEN_KEYS, allergenFilterStore, cleanAllergens, containsExcluded, productAllergens } from '../src/lib/design/allergens';
import { AA_LARGE, AA_TEXT, accentInk, checkPalette, contrastRatio, passesAA, readableOn } from '../src/lib/design/contrast';
import { fold, matchesQuery } from '../src/lib/design/search';
import {
  FALLBACK_TEMPLATE,
  FONT_KEYS,
  FONT_LABELS,
  FONT_PAIRS,
  SELECTABLE_TEMPLATES,
  TEMPLATES,
  TEMPLATE_KEYS,
  findFontPair,
  resolveTemplate,
  templateTokens,
  templateVariants,
} from '../src/lib/design/templates';
import { validateDesign } from '../src/lib/design/validate';
import { splitTitle } from '../src/lib/design/title';
import { ALLERGEN_KEYS as LEGAL_ALLERGENS } from '../src/lib/legal/platform';
import { getDesignDict } from '../src/i18n/design';
import { getDict } from '../src/i18n/dictionaries';
import { DEFAULT_THEME, MODES, THEME_PRESETS, parseTheme, themeToStyle } from '../src/lib/theme';
import { THEME_TEMPLATE_KEYS, THEME_TEMPLATES } from '../src/lib/onboarding/templates';
import type { CatalogCategory, CatalogProduct } from '../src/lib/catalog/types';

let passed = 0;
function ok(label: string) {
  passed++;
  console.log(`  ✓ ${label}`);
}
function section(title: string, fn: () => void) {
  console.log(`\n${title}`);
  fn();
}

section('Gabarits : résolution et repli', () => {
  assert.deepEqual([...TEMPLATE_KEYS], ['maison', 'street', 'bistro']);
  for (const raw of ['default', 'moderne', '', null, undefined, 42, 'inconnu', 'MAISON', '../etc']) {
    assert.equal(resolveTemplate(raw), 'maison', `repli pour ${String(raw)}`);
  }
  ok('« default », l’ancien « moderne », vide et inconnu retombent sur « maison »');
  assert.equal(resolveTemplate('maison'), 'maison');
  assert.equal(FALLBACK_TEMPLATE, 'maison');
  for (const k of TEMPLATE_KEYS) {
    assert.equal(resolveTemplate(k), TEMPLATES[k].status === 'ready' ? k : 'maison', `${k} : seuls les gabarits construits s’affichent`);
  }
  assert.ok(SELECTABLE_TEMPLATES.includes('maison') && SELECTABLE_TEMPLATES[0] === 'maison');
  assert.deepEqual(SELECTABLE_TEMPLATES, TEMPLATE_KEYS.filter((k) => TEMPLATES[k].status === 'ready'));
  ok('« maison » est sélectionnable et par défaut ; un gabarit « bientôt » n’est jamais affiché ni enregistré');
  assert.deepEqual(templateTokens('n’importe quoi'), TEMPLATES.maison.tokens);
  assert.deepEqual(templateVariants('n’importe quoi'), TEMPLATES.maison.variants);
  for (const k of TEMPLATE_KEYS) {
    const t = TEMPLATES[k].tokens;
    assert.ok(t.radius >= 0 && t.btnRadius >= 0 && t.borderW >= 1);
    assert.ok(['immersive', 'poster', 'split'].includes(TEMPLATES[k].variants.hero));
    assert.ok(['photo', 'sticker', 'menu'].includes(TEMPLATES[k].variants.card));
    assert.ok(TEMPLATES[k].fontPairs.length > 0);
    for (const pair of TEMPLATES[k].fontPairs) assert.ok(FONT_PAIRS.some((p) => p.key === pair), `${k} : couple ${pair} inconnu`);
  }
  assert.notEqual(TEMPLATES.street.variants.hero, TEMPLATES.maison.variants.hero);
  assert.notEqual(TEMPLATES.bistro.variants.card, TEMPLATES.maison.variants.card);
  ok('chaque gabarit a ses jetons, ses variantes de sections (héros, cartes) et ne propose que des couples de polices existants');
  assert.equal(findFontPair('fraunces', 'dmsans')?.key, 'maison');
  assert.equal(DEFAULT_THEME.fonts.heading, 'fraunces');
  assert.ok(TEMPLATES.maison.fontPairs[0] === 'maison');
  ok('le couple « Maison » (Fraunces + DM Sans) est le couple par défaut');
  assert.deepEqual(THEME_TEMPLATES.map((t) => t.key), ['maison', 'street', 'bistro'], 'l’assistant propose les trois gabarits');
  assert.ok(THEME_TEMPLATE_KEYS.includes('default'), 'l’ancienne clé « default » reste acceptée (lue comme maison)');
  ok('l’assistant de création propose les trois gabarits (« default » encore accepté)');
});

section('Contraste AA', () => {
  assert.equal(contrastRatio('#000000', '#FFFFFF').toFixed(2), '21.00');
  assert.equal(contrastRatio('#FFFFFF', '#FFFFFF').toFixed(2), '1.00');
  assert.ok(contrastRatio('#777777', '#FFFFFF') < AA_TEXT, 'gris #777 sur blanc : 4,48, refusé');
  assert.ok(contrastRatio('#767676', '#FFFFFF') >= AA_TEXT, 'gris #767676 sur blanc : 4,54, accepté');
  assert.ok(passesAA('#777777', '#FFFFFF', true) && !passesAA('#777777', '#FFFFFF'));
  assert.equal(AA_LARGE, 3);
  ok('rapports de contraste exacts (références WCAG) et seuils 4,5 / 3');
  let worst = 99;
  for (let i = 0; i < 3000; i++) {
    const bg = `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`.toUpperCase();
    worst = Math.min(worst, contrastRatio(readableOn(bg), bg));
  }
  assert.ok(worst >= AA_TEXT, `le texte des boutons reste lisible sur toute couleur (pire cas ${worst.toFixed(2)})`);
  ok('le texte noir/blanc choisi automatiquement atteint toujours 4,5:1 (3000 couleurs aléatoires)');
  for (const accent of ['#F5B301', '#0E7C4A', '#FFFFFF', '#000000', '#7A3FB5', '#E2622A', '#D4608A']) {
    for (const [name, m] of Object.entries(MODES)) {
      const ink = accentInk(accent, m.text, [m.bg, m.surface]);
      assert.ok(contrastRatio(ink, m.bg) >= AA_TEXT && contrastRatio(ink, m.surface) >= AA_TEXT, `accent ${accent} comme texte sur ${name}`);
    }
  }
  ok('l’accent utilisé comme texte (prix, liens) est corrigé pour atteindre AA sur toutes les ambiances');
  for (const [name, m] of Object.entries(MODES)) {
    const errors = checkPalette({ ...m, accent: '#0E7C4A', accentText: '#FFFFFF' }).filter((i) => i.level === 'error');
    assert.deepEqual(errors, [], `ambiance ${name} : ${JSON.stringify(errors)}`);
  }
  assert.deepEqual(checkPalette({ ...DEFAULT_THEME.colors }).filter((i) => i.level === 'error'), []);
  ok('toutes les ambiances proposées et la palette par défaut passent le contrôle AA du texte');
  const bad = checkPalette({ bg: '#FFFFFF', surface: '#FFFFFF', text: '#BBBBBB', muted: '#CCCCCC', accent: '#0E7C4A', accentText: '#FFFFFF' });
  assert.ok(bad.some((i) => i.id === 'text-bg' && i.level === 'error'));
  assert.ok(checkPalette({ ...DEFAULT_THEME.colors, accent: '#F6F6F3' }).some((i) => i.id === 'accent-bg' && i.level === 'warning'));
  ok('une palette illisible est détectée (erreur) ; un accent peu visible donne un avertissement');
});

section('Thème : lecture sûre', () => {
  const evil = parseTheme({
    colors: { bg: '#FFF; background:url(//evil)', accent: 'red', text: '#12345G', surface: 'javascript:1', muted: 5 },
    fonts: { heading: 'comic-sans', body: '"; }' },
    logoUrl: 'javascript:alert(1)',
    heroImageUrl: 'data:text/html,x',
    heroVideoUrl: 'ftp://x/y.mp4',
    tone: 'sarcastic',
    radius: 9999,
  });
  assert.equal(evil.colors.bg, DEFAULT_THEME.colors.bg);
  assert.equal(evil.colors.accent, DEFAULT_THEME.colors.accent);
  assert.equal(evil.fonts.heading, DEFAULT_THEME.fonts.heading);
  assert.equal(evil.logoUrl, null);
  assert.equal(evil.heroImageUrl, null);
  assert.equal(evil.heroVideoUrl, null);
  assert.equal(evil.tone, 'friendly');
  assert.equal(evil.radius, 32);
  ok('couleurs, polices, adresses et nombres invalides sont remplacés par des valeurs sûres (aucune injection CSS)');
  const forced = parseTheme({ colors: { accent: '#F5B301', accentText: '#F5B301' } });
  assert.equal(forced.colors.accentText, readableOn('#F5B301'));
  ok('le texte des boutons est recalculé : on ne peut pas enregistrer un bouton illisible');
  for (const th of [DEFAULT_THEME, ...Object.values(THEME_PRESETS).map((p) => parseTheme(p))]) {
    const style = themeToStyle(th, 'maison') as Record<string, string>;
    for (const [k, v] of Object.entries(style)) assert.ok(!/[;{}<>]/.test(v), `${k} contient un caractère interdit : ${v}`);
    assert.ok(contrastRatio(style['--c-accent-ink']!, th.colors.surface) >= AA_TEXT || th.colors.surface === th.colors.bg);
  }
  const s = themeToStyle(DEFAULT_THEME, 'default') as Record<string, string>;
  assert.equal(s['--radius'], `${TEMPLATES.maison.tokens.radius}px`);
  assert.equal((themeToStyle(DEFAULT_THEME) as Record<string, string>)['--radius'], `${DEFAULT_THEME.radius}px`);
  ok('les variables CSS générées sont sûres ; le gabarit fixe les formes (sans gabarit : anciens réglages, pour l’admin)');
  assert.equal((themeToStyle(parseTheme({ fonts: { heading: 'bebas', body: 'dmsans' } }), 'maison') as Record<string, string>)['--heading-weight'], '400');
  ok('une police à graisse unique (Bebas Neue) n’est jamais mise en gras artificiel');
});

section('Polices : liste blanche testée', () => {
  const fontsSource = readFileSync(new URL('../src/lib/fonts.ts', import.meta.url), 'utf8');
  const themeSource = readFileSync(new URL('../src/lib/theme.ts', import.meta.url), 'utf8');
  for (const key of FONT_KEYS) {
    assert.ok(FONT_LABELS[key], `libellé de ${key}`);
    const varName = themeSource.match(new RegExp(`${key}: 'var\\((--font-[a-z-]+)\\)'`))?.[1];
    assert.ok(varName, `variable CSS de ${key}`);
    assert.ok(fontsSource.includes(`variable: '${varName}'`), `${key} (${varName}) est chargée par src/lib/fonts.ts`);
  }
  ok(`les ${FONT_KEYS.length} polices autorisées sont toutes chargées (next/font) avec leur variable CSS`);
  assert.ok(fontsSource.includes("display: 'swap'") && !/display: '(block|auto)'/.test(fontsSource));
  ok('aucune police ne bloque l’affichage (display: swap)');
  const keys = new Set<string>();
  for (const p of FONT_PAIRS) {
    assert.ok(!keys.has(p.key), `couple en double : ${p.key}`);
    keys.add(p.key);
    assert.ok((FONT_KEYS as readonly string[]).includes(p.heading) && (FONT_KEYS as readonly string[]).includes(p.body));
  }
  assert.equal(findFontPair('sora', 'dmsans')?.key, 'moderne');
  assert.equal(findFontPair('sora', 'bebas'), undefined);
  assert.equal(findFontPair('comic', 'dmsans'), undefined);
  ok('seuls les couples de la liste sont reconnus (« sora + bebas » est refusé)');
});

section('Validation côté serveur de l’apparence', () => {
  const base = () => ({
    template: 'maison',
    theme: {
      colors: { bg: '#F6F6F3', surface: '#FFFFFF', text: '#14201A', muted: '#5A665F', line: '#E3E6E0', accent: '#0E7C4A' },
      fonts: { heading: 'sora', body: 'dmsans' },
      logoUrl: null as string | null,
      heroImageUrl: null as string | null,
      heroVideoUrl: null as string | null,
      tone: 'friendly' as const,
    },
  });
  const own = (u: string | null) => !u || u.startsWith('https://own.test/');
  const good = validateDesign(base(), own);
  assert.ok(good.ok && good.template === 'maison' && good.theme.colors.accentText === '#FFFFFF');
  ok('un thème valide est accepté, le texte des boutons est calculé par le serveur');
  const tamper = base();
  (tamper.theme.colors as Record<string, string>).accentText = '#0E7C4A';
  const t2 = validateDesign(tamper, own);
  assert.ok(t2.ok && t2.theme.colors.accentText === '#FFFFFF');
  ok('un `accentText` envoyé par le navigateur est ignoré');
  const err = (mut: (i: ReturnType<typeof base>) => void, part: string) => {
    const i = base();
    mut(i);
    const r = validateDesign(i, own);
    assert.ok(!r.ok && r.error.toLowerCase().includes(part.toLowerCase()), `attendu « ${part} », reçu ${JSON.stringify(r)}`);
  };
  err((i) => (i.template = 'neon'), 'inconnu');
  for (const k of ['street', 'bistro']) {
    const r = validateDesign({ ...base(), template: k }, own);
    assert.ok(r.ok && r.template === k, `${k} doit être enregistrable`);
  }
  // un gabarit annoncé mais pas construit (statut « soon ») est refusé par le serveur et jamais affiché
  const was = TEMPLATES.street.status;
  TEMPLATES.street.status = 'soon';
  err((i) => (i.template = 'street'), 'bientôt');
  assert.equal(resolveTemplate('street'), 'maison');
  TEMPLATES.street.status = was;
  ok('gabarit inconnu refusé ; Street et Bistro enregistrables ; un gabarit « bientôt » est refusé et jamais affiché');
  err((i) => (i.theme.fonts = { heading: 'comic', body: 'dmsans' }), 'polices');
  err((i) => (i.theme.fonts = { heading: 'sora', body: 'bebas' }), 'polices');
  ok('couple de polices hors liste refusé');
  err((i) => (i.theme.colors.accent = 'red'), 'apparence invalide');
  err((i) => (i.theme.colors.bg = '#FFF; x:y'), 'apparence invalide');
  ok('couleur hors format #RRGGBB refusée');
  err((i) => (i.theme.colors.text = '#CCCCCC'), 'lisible');
  err((i) => (i.theme.colors.muted = '#DDDDDD'), 'lisible');
  ok('texte illisible (contraste < 4,5) refusé avec un message clair');
  err((i) => (i.theme.logoUrl = 'https://evil.test/pixel.png'), 'média');
  err((i) => (i.theme.heroVideoUrl = 'javascript:alert(1)'), 'média');
  const media = base();
  media.theme.heroImageUrl = 'https://own.test/a.webp';
  assert.ok(validateDesign(media, own).ok);
  ok('médias : seul le stockage du restaurant est accepté');
  const warn = base();
  warn.theme.colors.accent = '#F6F6F3';
  const w = validateDesign(warn, own);
  assert.ok(w.ok && w.warnings.includes('accent-bg'));
  ok('un accent peu visible est accepté avec un avertissement');
});

section('Conformité visible : allergènes', () => {
  assert.deepEqual([...ALLERGEN_KEYS], [...LEGAL_ALLERGENS]);
  assert.equal(ALLERGEN_KEYS.length, 14);
  for (const locale of ['fr', 'en'] as const) {
    const d = getDict(locale);
    const dd = getDesignDict(locale);
    for (const k of ALLERGEN_KEYS) {
      assert.ok(d.allergens[k], `${locale} : nom de ${k}`);
      assert.ok(dd.allergens.short[k], `${locale} : abréviation de ${k}`);
    }
  }
  ok('les 14 allergènes réglementaires ont un nom et une abréviation en français et en anglais');
  assert.deepEqual(cleanAllergens(['milk', 'poison', 'gluten', 'milk']), ['gluten', 'milk']);
  assert.deepEqual(productAllergens({ allergens: ['sesame', 'x'] }), ['sesame']);
  assert.equal(containsExcluded({ allergens: ['gluten', 'milk'] }, ['milk']), true);
  assert.equal(containsExcluded({ allergens: ['gluten'] }, ['milk', 'eggs']), false);
  assert.equal(containsExcluded({ allergens: ['gluten'] }, []), false);
  assert.equal(containsExcluded({ allergens: [], allergensDeclared: true }, ['milk']), false);
  // non renseigné : jamais présenté comme sûr
  assert.equal(containsExcluded({ allergens: [] }, ['milk']), true);
  assert.equal(containsExcluded({ allergens: [] }, []), false);
  ok('le filtre exclut les produits contenant un allergène choisi, et seulement ceux-là');
  const mem = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  g.window = { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }, addEventListener: () => {} };
  allergenFilterStore.update('t', () => ['gluten', 'milk']);
  assert.equal(mem.get('winorder:allergen-filter:t'), '["gluten","milk"]');
  mem.set('winorder:allergen-filter:u', '["milk","evil","milk"]');
  assert.deepEqual(allergenFilterStore.get('u'), ['milk']);
  mem.set('winorder:allergen-filter:v', '{pas du json');
  assert.deepEqual(allergenFilterStore.get('v'), []);
  delete g.window;
  ok('le filtre est mémorisé sur l’appareil (par restaurant), relu sans erreur même si le contenu est abîmé');
});

section('Recherche et textes', () => {
  assert.equal(fold('  Crème   BRÛLÉE '), 'creme brulee');
  const cat = { id: 'c', name: { fr: 'Desserts' } } as unknown as CatalogCategory;
  const p = { name: { fr: 'Crème brûlée' }, description: { fr: 'Vanille de Madagascar' } } as unknown as CatalogProduct;
  assert.ok(matchesQuery(p, cat, 'creme brulee') && matchesQuery(p, cat, 'vanille dessert') && !matchesQuery(p, cat, 'burger'));
  ok('la recherche ignore accents et majuscules et exige tous les mots');
  const fr = getDesignDict('fr');
  const en = getDesignDict('en');
  const flat = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
  assert.deepEqual(flat(fr).sort(), flat(en).sort());
  ok('tous les textes du design existent en français et en anglais');
});

section('Grand titre de l’accueil', () => {
  assert.deepEqual(splitTitle('Des tacos qui claquent'), { pre: 'Des tacos qui ', em: 'claquent', post: '' });
  assert.deepEqual(splitTitle('Chez Momo'), { pre: 'Chez ', em: 'Momo', post: '' });
  assert.deepEqual(splitTitle('Momo'), { pre: '', em: 'Momo', post: '' });
  assert.deepEqual(splitTitle('Faim ? Commande en deux minutes.'), { pre: 'Faim ? Commande en ', em: 'deux minutes.', post: '' });
  ok('sans marque, le dernier mot (ou les deux derniers sur un long slogan) passe en italique de couleur');
  assert.deepEqual(splitTitle('Des *tacos* qui claquent'), { pre: 'Des ', em: 'tacos', post: ' qui claquent' });
  assert.deepEqual(splitTitle('  Le   goût   *vrai*  '), { pre: 'Le goût ', em: 'vrai', post: '' });
  assert.deepEqual(splitTitle(''), { pre: '', em: '', post: '' });
  ok('le gérant choisit le mot avec *étoiles* ; espaces multiples et titre vide ne cassent rien');
  const style = themeToStyle(DEFAULT_THEME, 'maison') as Record<string, string>;
  assert.ok(style['--c-deep']!.startsWith('color-mix(') && style['--c-accent-light']!.startsWith('color-mix('));
  assert.ok(!/[;{}<>]/.test(style['--c-deep']! + style['--c-accent-light']!));
  ok('couleurs dérivées de la marque (voile, appel final, pied de page) : valeurs CSS sûres');
});

console.log(`\n${passed} vérifications réussies.`);
