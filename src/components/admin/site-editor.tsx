'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { saveContent, saveDesign, saveIdentity, type ContentInput } from '@/app/actions/admin/site';
import { setTenantStatus } from '@/app/actions/admin/settings';
import { checkPalette } from '@/lib/design/contrast';
import type { TemplateKey } from '@/lib/design/templates';
import { readableOn, type Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input, Switch } from '@/components/ui/field';
import { Card } from './ui';
import { DesignTab } from './design-tab';
import { ThemePreview } from './theme-preview';
import { ContentCards } from './content-cards';
import { useToast } from './toast';

export function SiteEditor({
  slug,
  name: initialName,
  status: initialStatus,
  theme: initialTheme,
  template: initialTemplate,
  content: initialContent,
  isOperator,
}: {
  slug: string;
  name: string;
  status: string;
  theme: Theme;
  template: TemplateKey;
  content: ContentInput;
  isOperator: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<'look' | 'texts' | 'live'>('look');
  const [theme, setTheme] = useState(initialTheme);
  const [template, setTemplate] = useState<TemplateKey>(initialTemplate);
  const [content, setContent] = useState(initialContent);
  const [name, setName] = useState(initialName);
  const [status, setStatus] = useState(initialStatus);
  const [copied, setCopied] = useState(false);

  const dirty = useMemo(
    () => ({
      theme: JSON.stringify(theme) !== JSON.stringify(initialTheme) || template !== initialTemplate,
      content: JSON.stringify(content) !== JSON.stringify(initialContent),
      name: name.trim() !== initialName,
    }),
    [theme, template, content, name, initialTheme, initialTemplate, initialContent, initialName],
  );
  const anyDirty = dirty.theme || dirty.content || dirty.name;

  const hero = content.hero;
  const unreadable = checkPalette({ ...theme.colors, accentText: readableOn(theme.colors.accent) }).some((i) => i.level === 'error');

  const save = () =>
    start(async () => {
      const results = await Promise.all([
        dirty.theme
          ? saveDesign(slug, {
              template,
              theme: {
                colors: { bg: theme.colors.bg, surface: theme.colors.surface, text: theme.colors.text, muted: theme.colors.muted, line: theme.colors.line, accent: theme.colors.accent },
                fonts: theme.fonts,
                logoUrl: theme.logoUrl,
                heroImageUrl: theme.heroImageUrl,
                heroVideoUrl: theme.heroVideoUrl,
                tone: theme.tone,
              },
            })
          : null,
        dirty.content ? saveContent(slug, content) : null,
        dirty.name ? saveIdentity(slug, name) : null,
      ]);
      const failed = results.find((r) => r && !r.ok);
      if (failed && !failed.ok) return toast(failed.error, 'error');
      const warn = results.some((r) => r && r.ok && 'warnings' in r && r.warnings.length > 0);
      toast(warn ? 'Site enregistré — vérifie la lisibilité de tes couleurs' : 'Site enregistré — visible tout de suite');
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
            <DesignTab
              slug={slug}
              template={template}
              setTemplate={setTemplate}
              theme={theme}
              setTheme={setTheme}
              onSuggest={(eyebrow, subtitle) =>
                setContent((cur) => ({ ...cur, hero: { ...cur.hero, eyebrow: { ...cur.hero.eyebrow, fr: eyebrow }, subtitle: { ...cur.hero.subtitle, fr: subtitle } } }))
              }
            />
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
          <ThemePreview theme={theme} template={template} name={name || 'Mon snack'} title={hero.title.fr} eyebrow={hero.eyebrow.fr} />
          <p className="mt-3 text-sm text-muted">Les changements sont visibles sur le vrai site dès que tu enregistres.</p>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <p className="text-sm font-semibold text-muted">{unreadable ? 'Couleurs illisibles : corrige-les pour enregistrer' : anyDirty ? 'Modifications non enregistrées' : 'Tout est enregistré'}</p>
          <Button onClick={save} loading={pending} disabled={!anyDirty || unreadable}>
            Enregistrer
          </Button>
        </div>
      </div>
    </div>
  );
}
