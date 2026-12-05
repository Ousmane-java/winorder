'use client';

import { useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Clapperboard, Loader2, Trash2, XCircle } from 'lucide-react';
import { uploadCoverVideo } from '@/app/actions/admin/site';
import { AA_LARGE, AA_TEXT, checkPalette, contrastRatio, readableOn } from '@/lib/design/contrast';
import { FONT_PAIRS, TEMPLATES, TEMPLATE_KEYS, findFontPair, type TemplateKey } from '@/lib/design/templates';
import { MODES, TONES, TONE_SUGGESTIONS, type Theme, type Tone } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Card } from './ui';
import { ImageUpload } from './image-upload';
import { useToast } from './toast';

const ACCENTS = ['#0E7C4A', '#D9381E', '#E2622A', '#F5B301', '#2E5EAA', '#7A3FB5', '#C2185B', '#1B1B1B'];

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wide text-muted">{title}</p>
      {hint && <p className="mb-2.5 mt-0.5 text-sm text-muted">{hint}</p>}
      {!hint && <div className="mb-2.5" />}
      {children}
    </div>
  );
}

/** Mini-schéma de la structure d'un gabarit (pas une capture : ce qui change vraiment, c'est la mise en page). */
function Wireframe({ k }: { k: TemplateKey }) {
  const line = 'rounded-sm bg-ink/20';
  if (k === 'street')
    return (
      <div className="h-24 space-y-1.5 rounded-md border-2 border-ink/70 bg-surface p-2">
        <div className="h-8 rounded-sm bg-accent" />
        <div className="grid grid-cols-3 gap-1">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-9 border-2 border-ink/70 bg-bg" />
          ))}
        </div>
      </div>
    );
  if (k === 'bistro')
    return (
      <div className="h-24 space-y-1.5 rounded-md border border-line bg-surface p-2">
        <div className="mx-auto h-3 w-16 rounded-sm bg-ink/30" />
        <div className="h-1.5 w-full border-b border-dotted border-ink/40" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-1">
            <div className={cn('h-1.5 w-10', line)} />
            <div className="h-1.5 flex-1 border-b border-dotted border-ink/40" />
            <div className={cn('h-1.5 w-4', line)} />
          </div>
        ))}
      </div>
    );
  return (
    <div className="relative h-24 overflow-hidden rounded-[14px] border border-line bg-bg">
      <div className="relative h-14 bg-[color-mix(in_srgb,var(--c-accent)_40%,#111)]">
        <div className="absolute inset-x-2 top-1.5 h-3 rounded-full bg-white/90" />
        <div className="absolute inset-x-0 top-6 mx-auto h-2 w-16 rounded-sm bg-white/90" />
        <div className="absolute inset-x-0 top-9 mx-auto h-2 w-10 rounded-sm bg-white/60 italic" />
        <div className="absolute inset-x-0 bottom-1.5 mx-auto flex w-fit gap-1">
          <div className="h-2.5 w-9 rounded-full bg-accent" />
          <div className="h-2.5 w-7 rounded-full border border-white/60" />
        </div>
      </div>
      <div className="h-2.5 bg-accent" />
      <div className="mx-2 mt-1.5 grid grid-cols-3 gap-1">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-8 rounded-md bg-accent/25" />
        ))}
      </div>
    </div>
  );
}

const CHECK_LABELS: Record<string, string> = {
  'text-bg': 'Texte principal sur le fond',
  'text-surface': 'Texte principal sur les cartes',
  'muted-bg': 'Texte secondaire sur le fond',
  'muted-surface': 'Texte secondaire sur les cartes',
  'accenttext-accent': 'Texte des boutons',
  'accent-bg': 'Couleur principale sur le fond',
  'accent-text': 'Couleur principale utilisée comme texte',
};

export function DesignTab({
  slug,
  template,
  setTemplate,
  theme,
  setTheme,
  onSuggest,
}: {
  slug: string;
  template: TemplateKey;
  setTemplate: (t: TemplateKey) => void;
  theme: Theme;
  setTheme: React.Dispatch<React.SetStateAction<Theme>>;
  onSuggest: (eyebrow: string, subtitle: string) => void;
}) {
  const c = theme.colors;
  const setColors = (patch: Partial<Theme['colors']>) =>
    setTheme((t) => {
      const colors = { ...t.colors, ...patch };
      return { ...t, colors: { ...colors, accentText: readableOn(colors.accent) } };
    });
  const issues = checkPalette({ ...c, accentText: readableOn(c.accent) });
  // changer de gabarit propose ses polices de départ (seulement si les polices actuelles ne lui conviennent pas) ; couleurs et photos ne bougent jamais
  const pickTemplate = (k: TemplateKey) => {
    setTemplate(k);
    const keys = TEMPLATES[k].fontPairs;
    const current = findFontPair(theme.fonts.heading, theme.fonts.body, theme.headingUpper);
    const first = FONT_PAIRS.find((p) => p.key === keys[0]);
    if (first && (!current || !keys.includes(current.key))) setTheme((t) => ({ ...t, fonts: { heading: first.heading, body: first.body }, headingUpper: first.upper }));
  };
  const pairs = TEMPLATES[template].fontPairs.map((k) => FONT_PAIRS.find((p) => p.key === k)!).filter(Boolean);

  const ratio = (id: string): number => {
    const a = { ...c, accentText: readableOn(c.accent) };
    const map: Record<string, [string, string]> = {
      'text-bg': [a.text, a.bg],
      'text-surface': [a.text, a.surface],
      'muted-bg': [a.muted, a.bg],
      'muted-surface': [a.muted, a.surface],
      'accenttext-accent': [a.accentText, a.accent],
      'accent-bg': [a.accent, a.bg],
      'accent-text': [a.accent, a.bg],
    };
    const [x, y] = map[id]!;
    return contrastRatio(x, y);
  };

  return (
    <>
      <Card title="Gabarit" description="La mise en page du site : couverture, navigation, cartes de produits, fiche produit, panier. Tes couleurs, tes photos et tes textes s’appliquent à tous les gabarits ; changer de gabarit peut te proposer ses polices (tu peux les changer ensuite).">
        <div role="radiogroup" aria-label="Gabarit du site" className="grid gap-3 sm:grid-cols-3">
          {TEMPLATE_KEYS.map((k) => {
            const def = TEMPLATES[k];
            const soon = def.status !== 'ready';
            const on = template === k;
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={soon}
                onClick={() => pickTemplate(k)}
                className={cn(
                  'relative rounded-card border-2 p-2.5 text-left transition',
                  on ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-ink/30',
                  soon && 'cursor-not-allowed opacity-70 hover:border-line',
                )}
              >
                <Wireframe k={k} />
                <span className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="text-[15px] font-extrabold">{def.label}</span>
                  {soon ? (
                    <span className="rounded-full bg-ink/10 px-2 py-0.5 text-[11px] font-bold text-muted">Bientôt</span>
                  ) : (
                    on && <Check className="size-4 text-accent" strokeWidth={3} aria-label="Choisi" />
                  )}
                </span>
                <span className="mt-0.5 block text-xs leading-snug text-muted">{def.tagline}</span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card title="Logo et couverture" description="Les vraies photos font vendre : c’est ce qui change le plus l’allure du site.">
        <div className="grid gap-5 sm:grid-cols-2">
          <ImageUpload slug={slug} value={theme.logoUrl} onChange={(url) => setTheme((t) => ({ ...t, logoUrl: url }))} label="Logo" hint="Carré, fond uni ou transparent" aspect="aspect-square max-w-40" />
          <ImageUpload slug={slug} value={theme.heroImageUrl} onChange={(url) => setTheme((t) => ({ ...t, heroImageUrl: url }))} label="Photo de couverture" hint="Horizontale, 1400 px ou plus" aspect="aspect-[16/9]" />
        </div>
        <div className="mt-5 border-t border-line pt-5">
          <CoverVideoField slug={slug} value={theme.heroVideoUrl} onChange={(url) => setTheme((t) => ({ ...t, heroVideoUrl: url }))} />
        </div>
      </Card>

      <Card title="Couleurs" description="Le contraste est contrôlé automatiquement (norme d’accessibilité AA).">
        <div className="space-y-6">
          <Group title="Couleur principale">
            <div className="flex flex-wrap items-center gap-2.5">
              {ACCENTS.map((hex) => {
                const on = c.accent.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColors({ accent: hex })}
                    aria-label={`Couleur ${hex}`}
                    aria-pressed={on}
                    style={{ background: hex }}
                    className={cn('grid size-11 place-items-center rounded-full ring-offset-2 transition', on && 'ring-2 ring-ink')}
                  >
                    {on && <Check className="size-4" style={{ color: readableOn(hex) }} aria-hidden />}
                  </button>
                );
              })}
              <label className="ml-1 flex items-center gap-2 text-sm font-semibold text-muted">
                <input type="color" value={c.accent} onChange={(e) => setColors({ accent: e.target.value.toUpperCase() })} className="size-11 cursor-pointer rounded-full border border-line bg-transparent p-0.5" aria-label="Couleur principale personnalisée" />
                Autre
              </label>
            </div>
          </Group>
          <Group title="Ambiance (fond et textes)">
            <div className="flex flex-wrap gap-2.5">
              {Object.entries(MODES).map(([key, m]) => {
                const active = c.bg === m.bg && c.text === m.text;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={`Ambiance ${key}`}
                    aria-pressed={active}
                    onClick={() => setColors(m)}
                    style={{ background: m.bg, color: m.text, borderColor: active ? 'var(--c-accent)' : m.line }}
                    className={cn('grid h-11 w-16 place-items-center rounded-[10px] border-2 text-sm font-extrabold', active && 'ring-2 ring-accent/30')}
                  >
                    Aa
                  </button>
                );
              })}
            </div>
          </Group>
          <details className="rounded-card border border-line bg-bg p-4">
            <summary className="cursor-pointer text-sm font-bold">Réglages avancés des couleurs</summary>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {(
                [
                  ['bg', 'Fond de la page'],
                  ['surface', 'Fond des cartes'],
                  ['text', 'Texte principal'],
                  ['muted', 'Texte secondaire'],
                  ['line', 'Traits et bordures'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-3 rounded-[10px] border border-line bg-surface px-3 py-2 text-sm font-semibold">
                  {label}
                  <span className="flex items-center gap-2">
                    <code className="text-xs text-muted">{c[key]}</code>
                    <input type="color" value={c[key]} onChange={(e) => setColors({ [key]: e.target.value.toUpperCase() })} className="size-9 cursor-pointer rounded-full border border-line bg-transparent p-0.5" aria-label={label} />
                  </span>
                </label>
              ))}
            </div>
          </details>

          <Group title="Contrôle de lisibilité (AA)">
            <ul className="space-y-1.5" aria-live="polite">
              {(['text-bg', 'text-surface', 'muted-bg', 'muted-surface', 'accenttext-accent', 'accent-bg'] as const).map((id) => {
                const issue = issues.find((i) => i.id === id);
                const r = ratio(id);
                const need = id === 'accent-bg' ? AA_LARGE : AA_TEXT;
                return (
                  <li key={id} className={cn('flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm', issue ? (issue.level === 'error' ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn') : 'bg-ok-soft text-ok')}>
                    {issue ? issue.level === 'error' ? <XCircle className="size-4 shrink-0" aria-hidden /> : <AlertTriangle className="size-4 shrink-0" aria-hidden /> : <CheckCircle2 className="size-4 shrink-0" aria-hidden />}
                    <span className="flex-1 font-semibold">{CHECK_LABELS[id]}</span>
                    <span className="tabular-nums font-bold">{r.toFixed(1).replace('.', ',')} : 1</span>
                    <span className="hidden text-xs sm:inline">min. {String(need).replace('.', ',')}</span>
                  </li>
                );
              })}
            </ul>
            {issues.some((i) => i.level === 'error') && (
              <p className="mt-3 rounded-[10px] bg-danger-soft px-3.5 py-2.5 text-sm font-semibold text-danger">
                Ces couleurs rendent le site difficile à lire : choisis une ambiance ci-dessus ou rapproche le texte du noir (fond clair) ou du blanc (fond sombre). L’enregistrement est bloqué tant que c’est illisible.
              </p>
            )}
            {issues.some((i) => i.id === 'accent-bg') && (
              <p className="mt-3 rounded-[10px] bg-warn-soft px-3.5 py-2.5 text-sm font-medium text-warn">
                Ta couleur principale ressort peu sur le fond choisi : les boutons restent lisibles (le texte est ajusté automatiquement), mais une teinte plus foncée ou plus claire serait plus visible.
              </p>
            )}
            {issues.some((i) => i.id === 'accent-text') && !issues.some((i) => i.id === 'accent-bg') && (
              <p className="mt-3 text-xs text-muted">Quand la couleur principale sert de texte (prix, liens), elle est automatiquement assombrie ou éclaircie pour rester lisible.</p>
            )}
          </Group>
        </div>
      </Card>

      <Card title="Polices" description="Des couples testés pour la lisibilité (accents, prix), choisis pour ce gabarit.">
        <div className="grid gap-2.5 sm:grid-cols-2">
          {pairs.map((p) => {
            const active = theme.fonts.heading === p.heading && theme.fonts.body === p.body;
            return (
              <button
                key={p.key}
                type="button"
                aria-pressed={active}
                onClick={() => setTheme((t) => ({ ...t, fonts: { heading: p.heading, body: p.body }, headingUpper: p.upper }))}
                className={cn('rounded-card border-2 px-4 py-3 text-left transition', active ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-ink/30')}
              >
                <span
                  className="block text-xl leading-tight"
                  style={{ fontFamily: `var(--font-${p.heading === 'dmsans' ? 'dmsans' : p.heading === 'inter' ? 'inter-site' : p.heading})`, textTransform: p.upper ? 'uppercase' : 'none', fontWeight: p.heading === 'bebas' ? 400 : 700 }}
                >
                  Tacos 2 viandes
                </span>
                <span className="mt-0.5 block text-sm text-muted" style={{ fontFamily: `var(--font-${p.body === 'inter' ? 'inter-site' : p.body})` }}>
                  Crudités, sauces maison · 8,50 €
                </span>
                <span className="mt-1.5 block text-xs font-bold text-muted">
                  {p.label} · {p.mood}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card title="Ton des textes" description="Choisis l’ambiance de tes phrases : on te propose un titre d’accroche et une présentation à adapter.">
        <div role="radiogroup" aria-label="Ton des textes" className="flex flex-wrap gap-2">
          {TONES.map((t: Tone) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={theme.tone === t}
              onClick={() => setTheme((th) => ({ ...th, tone: t }))}
              className={cn('min-h-11 rounded-[10px] border px-4 text-sm font-bold transition', theme.tone === t ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface hover:border-ink/30')}
            >
              {TONE_SUGGESTIONS[t].label}
            </button>
          ))}
        </div>
        <div className="mt-4 rounded-card border border-line bg-bg p-4 text-sm">
          <p className="font-bold">{TONE_SUGGESTIONS[theme.tone].eyebrow}</p>
          <p className="mt-1 text-muted">{TONE_SUGGESTIONS[theme.tone].subtitle}</p>
          <button
            type="button"
            onClick={() => onSuggest(TONE_SUGGESTIONS[theme.tone].eyebrow, TONE_SUGGESTIONS[theme.tone].subtitle)}
            className="mt-3 min-h-11 rounded-btn border border-line bg-surface px-4 text-sm font-bold transition hover:border-ink/30"
          >
            Utiliser ces textes sur mon accueil
          </button>
          <p className="mt-2 text-xs text-muted">Les textes sont modifiables dans l’onglet « Textes ». Pense à enregistrer.</p>
        </div>
      </Card>
    </>
  );
}

/** Vidéo de couverture : courte boucle muette ; la photo de couverture sert d'affiche et de repli. */
function CoverVideoField({ slug, value, onChange }: { slug: string; value: string | null; onChange: (url: string | null) => void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set('file', file);
      const res = await uploadCoverVideo(slug, fd);
      if (res.ok) onChange(res.url);
      else toast(res.error, 'error');
    } catch {
      toast('Envoi impossible.', 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold">
        Vidéo de couverture <span className="ml-1 text-xs font-normal text-muted">facultatif · MP4 ou WebM · 8 Mo max · 5 à 10 secondes, sans son</span>
      </p>
      {value ? (
        <div className="flex items-center gap-3 rounded-card border border-line bg-bg p-3">
          <video src={value} muted loop playsInline autoPlay className="h-16 w-28 rounded-md bg-ink/10 object-cover" aria-label="Aperçu de la vidéo de couverture" />
          <button type="button" onClick={() => onChange(null)} className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-btn border border-line px-3.5 text-sm font-bold text-danger transition hover:bg-danger-soft">
            <Trash2 className="size-4" aria-hidden /> Retirer
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="inline-flex min-h-11 items-center gap-2 rounded-btn border border-dashed border-line px-4 text-sm font-bold text-muted transition hover:text-ink"
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Clapperboard className="size-4" aria-hidden />}
          Ajouter une vidéo
        </button>
      )}
      <input ref={input} type="file" accept="video/mp4,video/webm" className="sr-only" tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} aria-label="Choisir une vidéo" />
      <p className="mt-1.5 text-xs text-muted">La photo ci-dessus s’affiche en attendant la vidéo, et pour les visiteurs qui ont demandé moins d’animations.</p>
    </div>
  );
}
