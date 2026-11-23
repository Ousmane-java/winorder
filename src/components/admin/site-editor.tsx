'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { saveContent, saveIdentity, saveTheme, type ContentInput } from '@/app/actions/admin/site';
import { setTenantStatus } from '@/app/actions/admin/settings';
import { FONT_PAIRS, MODES, readableOn, type Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input, Switch } from '@/components/ui/field';
import { Card } from './ui';
import { ImageUpload } from './image-upload';
import { ThemePreview } from './theme-preview';
import { ContentCards } from './content-cards';
import { useToast } from './toast';

const ACCENTS = ['#D9381E', '#E2622A', '#F5B301', '#2F7A4F', '#2E5EAA', '#7A3FB5', '#D4608A', '#1B1B1B'];

function Choice<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-[10px] border px-3.5 py-2 text-sm font-bold transition',
            o.value === value ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface hover:border-ink/30',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-muted">{title}</p>
      {children}
    </div>
  );
}

export function SiteEditor({
  slug,
  name: initialName,
  status: initialStatus,
  theme: initialTheme,
  content: initialContent,
  isOperator,
}: {
  slug: string;
  name: string;
  status: string;
  theme: Theme;
  content: ContentInput;
  isOperator: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<'look' | 'texts' | 'live'>('look');
  const [theme, setTheme] = useState(initialTheme);
  const [content, setContent] = useState(initialContent);
  const [name, setName] = useState(initialName);
  const [status, setStatus] = useState(initialStatus);
  const [copied, setCopied] = useState(false);

  const dirty = useMemo(
    () => ({
      theme: JSON.stringify(theme) !== JSON.stringify(initialTheme),
      content: JSON.stringify(content) !== JSON.stringify(initialContent),
      name: name.trim() !== initialName,
    }),
    [theme, content, name, initialTheme, initialContent, initialName],
  );
  const anyDirty = dirty.theme || dirty.content || dirty.name;

  const hero = content.hero;
  const setColors = (patch: Partial<Theme['colors']>) => setTheme((t) => ({ ...t, colors: { ...t.colors, ...patch } }));
  const setAccent = (hex: string) => setColors({ accent: hex, accentText: readableOn(hex) });

  const save = () =>
    start(async () => {
      const results = await Promise.all([
        dirty.theme ? saveTheme(slug, theme) : null,
        dirty.content ? saveContent(slug, content) : null,
        dirty.name ? saveIdentity(slug, name) : null,
      ]);
      const failed = results.find((r) => r && !r.ok);
      if (failed && !failed.ok) return toast(failed.error, 'error');
      toast('Site enregistré — visible tout de suite');
      router.refresh();
    });

  const toggleLive = (live: boolean) => {
    setStatus(live ? 'live' : 'draft');
    start(async () => {
      const res = await setTenantStatus(slug, live ? 'live' : 'draft');
      if (!res.ok) {
        setStatus(live ? 'draft' : 'live');
        return toast(res.error, 'error');
      }
      toast(live ? 'Le site est en ligne' : 'Le site est hors ligne');
      router.refresh();
    });
  };

  const tabs = [
    { key: 'look' as const, label: 'Apparence' },
    { key: 'texts' as const, label: 'Textes' },
    { key: 'live' as const, label: isOperator ? 'Mise en ligne' : 'Adresses du site' },
  ];

  return (
    <div className="pb-24">
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn('-mb-px shrink-0 border-b-2 px-4 py-3 text-[15px] font-bold transition', tab === t.key ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink')}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="space-y-6">
          {tab === 'look' && (
            <>
              <Card title="Couleurs">
                <div className="space-y-6">
                  <Group title="Couleur principale">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {ACCENTS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setAccent(hex)}
                          aria-label={`Couleur ${hex}`}
                          aria-pressed={theme.colors.accent.toLowerCase() === hex.toLowerCase()}
                          style={{ background: hex }}
                          className={cn('grid size-9 place-items-center rounded-full ring-offset-2 transition', theme.colors.accent.toLowerCase() === hex.toLowerCase() && 'ring-2 ring-ink')}
                        >
                          {theme.colors.accent.toLowerCase() === hex.toLowerCase() && <Check className="size-4" style={{ color: readableOn(hex) }} aria-hidden />}
                        </button>
                      ))}
                      <label className="ml-1 flex items-center gap-2 text-sm font-semibold text-muted">
                        <input
                          type="color"
                          value={theme.colors.accent}
                          onChange={(e) => setAccent(e.target.value.toUpperCase())}
                          className="size-9 cursor-pointer rounded-full border border-line bg-transparent p-0.5"
                          aria-label="Couleur personnalisée"
                        />
                        Autre
                      </label>
                    </div>
                  </Group>
                  <Group title="Ambiance (fond et textes)">
                    <div className="flex flex-wrap gap-2.5">
                      {Object.entries(MODES).map(([key, m]) => {
                        const active = theme.colors.bg === m.bg;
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
                </div>
              </Card>

              <Card title="Style">
                <div className="space-y-6">
                  <Group title="Typographie">
                    <div className="grid gap-2 sm:grid-cols-2">
                      {FONT_PAIRS.map((p) => {
                        const active = theme.fonts.heading === p.heading && theme.headingUpper === p.upper;
                        return (
                          <button
                            key={p.key}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setTheme((t) => ({ ...t, fonts: { heading: p.heading, body: p.body }, headingUpper: p.upper }))}
                            className={cn('rounded-[10px] border px-3.5 py-3 text-left transition', active ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-ink/30')}
                          >
                            <span className="block text-base font-extrabold">{p.label}</span>
                            <span className="text-xs text-muted">{p.heading} + {p.body}</span>
                          </button>
                        );
                      })}
                    </div>
                  </Group>
                  <Group title="Boutons">
                    <Choice label="Forme des boutons" value={theme.btnStyle} onChange={(v) => setTheme((t) => ({ ...t, btnStyle: v }))} options={[{ value: 'square', label: 'Carrés' }, { value: 'round', label: 'Arrondis' }, { value: 'pill', label: 'Pilules' }]} />
                  </Group>
                  <Group title="Arrondi des cartes et photos">
                    <Choice label="Arrondi" value={theme.radius} onChange={(v) => setTheme((t) => ({ ...t, radius: v }))} options={[0, 6, 14, 28].map((n) => ({ value: n, label: n === 0 ? 'Aucun' : `${n} px` }))} />
                  </Group>
                  <Group title="En-tête de la page d’accueil">
                    <Choice label="Style d’en-tête" value={theme.heroVariant} onChange={(v) => setTheme((t) => ({ ...t, heroVariant: v }))} options={[{ value: 'poster', label: 'Affiche' }, { value: 'center', label: 'Centré' }, { value: 'split', label: 'Dédoublé' }]} />
                  </Group>
                  <Group title="Présentation de la carte">
                    <Choice label="Style de la carte" value={theme.menuVariant} onChange={(v) => setTheme((t) => ({ ...t, menuVariant: v }))} options={[{ value: 'grid', label: 'Grille de cartes' }, { value: 'list', label: 'Liste avec pointillés' }]} />
                  </Group>
                </div>
              </Card>

              <Card title="Images">
                <div className="grid gap-5 sm:grid-cols-2">
                  <ImageUpload slug={slug} value={theme.logoUrl} onChange={(url) => setTheme((t) => ({ ...t, logoUrl: url }))} label="Logo" hint="Carré, fond transparent" aspect="aspect-square max-w-40" />
                  <ImageUpload slug={slug} value={theme.heroImageUrl} onChange={(url) => setTheme((t) => ({ ...t, heroImageUrl: url }))} label="Visuel d’accueil" hint="Style « Dédoublé »" />
                </div>
              </Card>
            </>
          )}

          {tab === 'texts' && (
            <>
              <Card title="Nom du snack">
                <Field label="Nom affiché sur le site" htmlFor="s-name">
                  <Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
                </Field>
              </Card>
              <ContentCards content={content} setContent={setContent} />
            </>
          )}

          {tab === 'live' && (
            <Card title={isOperator ? 'Mise en ligne' : 'Adresses du site'} description={isOperator ? 'Un site hors ligne n’est visible de personne : idéal pendant la préparation.' : 'Les liens de ton site, à partager à tes clients.'}>
              <div className="space-y-5">
                <label className="flex items-center justify-between gap-4">
                  <span>
                    <span className="block font-bold">{status === 'live' ? 'Le site est en ligne' : 'Le site est hors ligne'}</span>
                    <span className="text-sm text-muted">{status === 'live' ? 'Les clients peuvent voir la carte et commander.' : 'Personne ne peut accéder au site.'}</span>
                  </span>
                  {isOperator ? (
                    <Switch label="Site en ligne" checked={status === 'live'} onChange={toggleLive} disabled={pending} />
                  ) : (
                    <span className="rounded-full bg-ink/[0.06] px-3 py-1 text-sm font-semibold">{status === 'live' ? 'En ligne' : 'Hors ligne'}</span>
                  )}
                </label>
                <div className="rounded-card border border-line bg-bg p-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Adresses du site</p>
                  {(['fr', 'en'] as const).map((l) => (
                    <div key={l} className="flex items-center justify-between gap-3 py-1.5">
                      <code className="truncate text-sm font-semibold">{`/${l}/${slug}`}</code>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(`${window.location.origin}/${l}/${slug}`);
                            setCopied(true);
                            setTimeout(() => setCopied(false), 1800);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-accent hover:bg-accent-soft"
                        >
                          {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                          Copier
                        </button>
                        <a href={`/${l}/${slug}`} target="_blank" rel="noopener noreferrer" className="grid size-8 place-items-center rounded-full text-muted hover:bg-ink/[0.06] hover:text-ink" aria-label="Ouvrir">
                          <ExternalLink className="size-4" aria-hidden />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-sm text-muted">
                  {isOperator ? 'Le nom de domaine personnalisé (ex. monsnack.fr) se branche à la mise en production.' : 'La mise en ligne ou le retrait du site est géré avec l’équipe Winorder : écris-nous depuis Support si besoin.'}
                </p>
              </div>
            </Card>
          )}
        </div>

        <div className="xl:sticky xl:top-6 xl:self-start">
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-muted">Aperçu en direct</p>
          <ThemePreview
            theme={theme}
            name={name || 'Mon snack'}
            eyebrow={hero.eyebrow.fr}
            title={hero.title.fr || name}
            subtitle={hero.subtitle.fr}
          />
          <p className="mt-3 text-sm text-muted">Les changements sont visibles sur le vrai site dès que tu enregistres.</p>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <p className="text-sm font-semibold text-muted">{anyDirty ? 'Modifications non enregistrées' : 'Tout est enregistré'}</p>
          <Button onClick={save} loading={pending} disabled={!anyDirty}>
            Enregistrer
          </Button>
        </div>
      </div>
    </div>
  );
}
