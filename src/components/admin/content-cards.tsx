'use client';

import type { Dispatch, SetStateAction } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ContentInput } from '@/app/actions/admin/site';
import { ENGAGEMENT_ICONS, type EngagementIcon } from '@/lib/data/content';
import { cn } from '@/lib/utils';
import { ENGAGEMENT_GLYPHS } from '@/components/site/engagement-icon';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Card } from './ui';

/** Textes du site : page d'accueil et engagements. Partagé entre l'éditeur du gérant et celui de l'opérateur. */
export function ContentCards({ content, setContent }: { content: ContentInput; setContent: Dispatch<SetStateAction<ContentInput>> }) {
  const hero = content.hero;
  const setLoc = (key: 'eyebrow' | 'title' | 'subtitle', lang: 'fr' | 'en', value: string) =>
    setContent((c) => ({ ...c, hero: { ...c.hero, [key]: { ...c.hero[key], [lang]: value } } }));

  return (
    <>
      <Card title="Page d’accueil" description="Le grand titre de l’accueil donne envie de commander. Son dernier mot s’affiche en italique de ta couleur ; pour choisir un autre mot, entoure-le d’étoiles (ex. : Des *tacos* qui claquent). Le sous-titre sert de texte de présentation « Bienvenue chez… ».">
                <div className="space-y-4">
                  {(['eyebrow', 'title', 'subtitle'] as const).map((key) => (
                    <div key={key} className="grid gap-3 sm:grid-cols-2">
                      <Field label={`${{ eyebrow: 'Sur-titre', title: 'Grand titre (accroche)', subtitle: 'Texte de présentation' }[key]} (français)`}>
                        {key === 'subtitle' ? (
                          <Textarea rows={2} value={hero[key].fr} onChange={(e) => setLoc(key, 'fr', e.target.value)} maxLength={240} />
                        ) : (
                          <Textarea rows={key === 'title' ? 2 : 1} value={hero[key].fr} onChange={(e) => setLoc(key, 'fr', e.target.value)} maxLength={key === 'title' ? 120 : 60} />
                        )}
                      </Field>
                      <Field label="Anglais">
                        <Textarea rows={key === 'subtitle' || key === 'title' ? 2 : 1} value={hero[key].en ?? ''} onChange={(e) => setLoc(key, 'en', e.target.value)} maxLength={key === 'subtitle' ? 240 : key === 'title' ? 120 : 60} />
                      </Field>
                    </div>
                  ))}
                  <p className="text-sm text-muted">Astuce : dans le titre, un retour à la ligne crée deux lignes sur le site.</p>
                </div>
              </Card>
              <Card title="Nos engagements" description="Trois ou quatre promesses courtes, avec un pictogramme. Ne mets que ce que le snack confirme.">
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Titre de la section (français)">
                      <Input value={content.engagementsTitle.fr} onChange={(e) => setContent((c) => ({ ...c, engagementsTitle: { ...c.engagementsTitle, fr: e.target.value } }))} maxLength={80} />
                    </Field>
                    <Field label="Anglais">
                      <Input value={content.engagementsTitle.en ?? ''} onChange={(e) => setContent((c) => ({ ...c, engagementsTitle: { ...c.engagementsTitle, en: e.target.value } }))} maxLength={80} />
                    </Field>
                  </div>
                  <ul className="space-y-3">
                    {content.engagements.map((e, i) => (
                      <li key={i} className="rounded-card border border-line bg-bg p-4">
                        <div className="mb-3 flex flex-wrap items-center gap-1.5">
                          {ENGAGEMENT_ICONS.map((icon) => {
                            const Icon = ENGAGEMENT_GLYPHS[icon as EngagementIcon];
                            const active = e.icon === icon;
                            return (
                              <button
                                key={icon}
                                type="button"
                                aria-label={icon}
                                aria-pressed={active}
                                onClick={() => setContent((c) => ({ ...c, engagements: c.engagements.map((x, j) => (j === i ? { ...x, icon } : x)) }))}
                                className={cn('grid size-9 place-items-center rounded-full border transition', active ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-muted hover:text-ink')}
                              >
                                <Icon className="size-4" aria-hidden />
                              </button>
                            );
                          })}
                          <button type="button" aria-label="Supprimer l’engagement" onClick={() => setContent((c) => ({ ...c, engagements: c.engagements.filter((_, j) => j !== i) }))} className="ml-auto grid size-9 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger">
                            <Trash2 className="size-4" aria-hidden />
                          </button>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Input aria-label="Titre (français)" placeholder="Titre" value={e.title.fr} onChange={(ev) => setContent((c) => ({ ...c, engagements: c.engagements.map((x, j) => (j === i ? { ...x, title: { ...x.title, fr: ev.target.value } } : x)) }))} maxLength={60} />
                          <Input aria-label="Titre (anglais)" placeholder="Title" value={e.title.en ?? ''} onChange={(ev) => setContent((c) => ({ ...c, engagements: c.engagements.map((x, j) => (j === i ? { ...x, title: { ...x.title, en: ev.target.value } } : x)) }))} maxLength={60} />
                          <Textarea aria-label="Texte (français)" placeholder="Texte" rows={2} value={e.text.fr} onChange={(ev) => setContent((c) => ({ ...c, engagements: c.engagements.map((x, j) => (j === i ? { ...x, text: { ...x.text, fr: ev.target.value } } : x)) }))} maxLength={200} />
                          <Textarea aria-label="Texte (anglais)" placeholder="Text" rows={2} value={e.text.en ?? ''} onChange={(ev) => setContent((c) => ({ ...c, engagements: c.engagements.map((x, j) => (j === i ? { ...x, text: { ...x.text, en: ev.target.value } } : x)) }))} maxLength={200} />
                        </div>
                      </li>
                    ))}
                  </ul>
                  {content.engagements.length < 6 && (
                    <button
                      type="button"
                      onClick={() => setContent((c) => ({ ...c, engagements: [...c.engagements, { icon: 'sparkles', title: { fr: '' }, text: { fr: '' } }] }))}
                      className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-bold text-accent hover:bg-accent-soft"
                    >
                      <Plus className="size-4" aria-hidden />
                      Ajouter un engagement
                    </button>
                  )}
                </div>
              </Card>
    </>
  );
}
