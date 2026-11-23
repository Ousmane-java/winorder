'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, LayoutTemplate, SquareDashed } from 'lucide-react';
import { createTenant } from '@/app/actions/admin/tenants';
import { cn, slugify } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Card } from './ui';

export function NewTenantForm() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [touched, setTouched] = useState(false);
  const [template, setTemplate] = useState<'snack' | 'empty'>('snack');
  const [error, setError] = useState<string | null>(null);

  const effectiveSlug = touched ? slug : slugify(name);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await createTenant({ name, slug: effectiveSlug, template });
      if (!res.ok) return setError(res.error);
      router.push(`/admin/${res.slug}/site`);
    });
  };

  const templates = [
    { key: 'snack' as const, icon: LayoutTemplate, title: 'Modèle snack', text: 'Tacos, burgers, sandwichs, galettes, salades, boissons, desserts, avec viandes, sauces, crudités, extras et menus déjà réglés. Tu ajustes les prix.' },
    { key: 'empty' as const, icon: SquareDashed, title: 'Carte vide', text: 'Tu construis la carte de zéro : catégories, produits, options.' },
  ];

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card title="Le snack">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nom du snack" htmlFor="t-name">
            <Input id="t-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
          </Field>
          <Field label="Adresse du site" hint="/fr/…" htmlFor="t-slug">
            <Input
              id="t-slug"
              value={effectiveSlug}
              onChange={(e) => {
                setTouched(true);
                setSlug(slugify(e.target.value));
              }}
              maxLength={41}
            />
          </Field>
        </div>
      </Card>

      <Card title="Point de départ">
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Modèle">
          {templates.map((t) => (
            <button
              key={t.key}
              type="button"
              role="radio"
              aria-checked={template === t.key}
              onClick={() => setTemplate(t.key)}
              className={cn('relative rounded-card border-2 p-4 text-left transition', template === t.key ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-ink/30')}
            >
              <t.icon className="mb-3 size-6 text-accent" aria-hidden />
              <span className="block font-extrabold">{t.title}</span>
              <span className="mt-1 block text-sm leading-snug text-muted">{t.text}</span>
              {template === t.key && (
                <span className="absolute right-3 top-3 grid size-6 place-items-center rounded-full bg-accent text-accent-fg">
                  <Check className="size-3.5" strokeWidth={3} aria-hidden />
                </span>
              )}
            </button>
          ))}
        </div>
      </Card>

      {error && <p role="alert" className="rounded-card bg-danger-soft px-4 py-3 text-sm font-bold text-danger">{error}</p>}
      <div className="flex justify-end">
        <Button type="submit" size="lg" loading={pending} disabled={!name.trim() || effectiveSlug.length < 2}>
          Créer le snack
        </Button>
      </div>
    </form>
  );
}
