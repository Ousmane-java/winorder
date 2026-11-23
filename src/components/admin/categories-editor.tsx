'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { deleteCategory, moveCategory, saveCategory, toggleCategory } from '@/app/actions/admin/catalog';
import type { AdminCategory } from '@/lib/data/admin-catalog';
import { Button } from '@/components/ui/button';
import { Input, Select, Switch } from '@/components/ui/field';
import { resolveVisual } from '@/lib/visuals';
import { ItemImage } from '@/components/site/item-image';
import { ThumbUpload } from './image-upload';
import { Card } from './ui';
import { useToast } from './toast';

const UPSELL = [
  { value: 'none', label: 'Jamais proposée' },
  { value: 'always', label: 'Toujours proposée avant le paiement' },
  { value: 'alone_only', label: 'Proposée si le produit est pris seul' },
] as const;

export function CategoriesEditor({ slug, role, categories }: { slug: string; role: 'operator' | 'manager'; categories: AdminCategory[] }) {
  const isOperator = role === 'operator';
  return (
    <div className="space-y-6">
      {!isOperator && (
        <p className="rounded-card border border-line bg-surface px-4 py-3 text-sm text-muted">
          Tu peux afficher ou masquer une catégorie. L’ordre et les suggestions avant paiement sont réglés par Winorder.
        </p>
      )}
      <Card title="Catégories" description="Les rubriques de ta carte. Les suggestions apparaissent après l’ajout d’un produit (ex. « Un dessert ? »)." padded={false}>
        <ul className="divide-y divide-line">
          {categories.map((c, i) => (
            <CategoryRow key={`${c.id}:${c.name.fr}:${c.name.en}:${c.upsellMode}:${c.isActive}:${c.sortOrder}:${c.imageUrl}`} slug={slug} isOperator={isOperator} category={c} first={i === 0} last={i === categories.length - 1} />
          ))}
        </ul>
        {categories.length === 0 && <p className="p-5 text-sm text-muted">Aucune catégorie pour l’instant.</p>}
      </Card>
      {isOperator && <NewCategory slug={slug} />}
    </div>
  );
}

function CategoryRow({ slug, isOperator, category, first, last }: { slug: string; isOperator: boolean; category: AdminCategory; first: boolean; last: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [fr, setFr] = useState(category.name.fr);
  const [en, setEn] = useState(category.name.en ?? '');
  const [upsell, setUpsell] = useState<AdminCategory['upsellMode']>(category.upsellMode);
  const [active, setActive] = useState(category.isActive);
  const [image, setImage] = useState(category.imageUrl);
  const dirty = image !== category.imageUrl || fr !== category.name.fr || en !== (category.name.en ?? '') || upsell !== category.upsellMode || (isOperator && active !== category.isActive);

  const save = () =>
    start(async () => {
      const res = await saveCategory(slug, { id: category.id, name: { fr, en: en || undefined }, upsellMode: upsell, isActive: active, imageUrl: image });
      if (!res.ok) return toast(res.error, 'error');
      toast('Catégorie enregistrée');
      router.refresh();
    });

  const flip = (value: boolean) => {
    setActive(value);
    if (isOperator) return; // l'opérateur enregistre avec le bouton
    start(async () => {
      const res = await toggleCategory(slug, category.id, value);
      if (!res.ok) {
        setActive(!value);
        return toast(res.error, 'error');
      }
      toast(value ? 'Catégorie affichée' : 'Catégorie masquée');
      router.refresh();
    });
  };

  const move = (dir: 'up' | 'down') =>
    start(async () => {
      const res = await moveCategory(slug, category.id, dir);
      if (!res.ok) return toast(res.error, 'error');
      router.refresh();
    });

  const remove = () => {
    if (!window.confirm(`Supprimer la catégorie « ${category.name.fr} » ?`)) return;
    start(async () => {
      const res = await deleteCategory(slug, category.id);
      if (!res.ok) return toast(res.error, 'error');
      toast('Catégorie supprimée');
      router.refresh();
    });
  };

  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-4">
      {isOperator && (
        <div className="flex flex-col">
          <button type="button" aria-label="Monter" disabled={first || pending} onClick={() => move('up')} className="grid size-5 place-items-center rounded text-muted hover:text-ink disabled:opacity-25"><ArrowUp className="size-3.5" aria-hidden /></button>
          <button type="button" aria-label="Descendre" disabled={last || pending} onClick={() => move('down')} className="grid size-5 place-items-center rounded text-muted hover:text-ink disabled:opacity-25"><ArrowDown className="size-3.5" aria-hidden /></button>
        </div>
      )}
      {isOperator ? (
        <ThumbUpload slug={slug} value={image} onChange={setImage} visual={resolveVisual({ name: { fr }, of: 'category' })} label={category.name.fr} size="size-14" />
      ) : (
        <ItemImage src={category.imageUrl} visual={resolveVisual({ name: { fr: category.name.fr }, of: 'category' })} className="size-14 shrink-0 rounded-[10px]" />
      )}
      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.3fr]">
        <Input aria-label="Nom (français)" value={fr} onChange={(e) => setFr(e.target.value)} disabled={!isOperator} maxLength={80} />
        <Input aria-label="Nom (anglais)" placeholder="Nom en anglais" value={en} onChange={(e) => setEn(e.target.value)} disabled={!isOperator} maxLength={80} />
        <Select aria-label="Suggestion avant paiement" value={upsell} onChange={(e) => setUpsell(e.target.value as AdminCategory['upsellMode'])} disabled={!isOperator}>
          {UPSELL.map((u) => (
            <option key={u.value} value={u.value}>{u.label}</option>
          ))}
        </Select>
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <Switch label={`Afficher ${category.name.fr}`} checked={active} onChange={flip} />
        Visible
      </label>
      <span className="w-16 text-sm tabular-nums text-muted">{category.productCount} produit{category.productCount > 1 ? 's' : ''}</span>
      {isOperator && (
        <div className="flex items-center gap-1">
          {dirty && (
            <Button size="sm" onClick={save} loading={pending}>
              Enregistrer
            </Button>
          )}
          <button type="button" aria-label="Supprimer" onClick={remove} className="grid size-10 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger">
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      )}
    </li>
  );
}

function NewCategory({ slug }: { slug: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [fr, setFr] = useState('');
  const [en, setEn] = useState('');
  return (
    <Card title="Nouvelle catégorie">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <Input aria-label="Nom (français)" placeholder="Ex. Kebabs" value={fr} onChange={(e) => setFr(e.target.value)} maxLength={80} />
        </div>
        <div className="min-w-48 flex-1">
          <Input aria-label="Nom (anglais)" placeholder="Nom en anglais (facultatif)" value={en} onChange={(e) => setEn(e.target.value)} maxLength={80} />
        </div>
        <Button
          loading={pending}
          disabled={!fr.trim()}
          onClick={() =>
            start(async () => {
              const res = await saveCategory(slug, { name: { fr, en: en || undefined }, upsellMode: 'none', isActive: true, imageUrl: null });
              if (!res.ok) return toast(res.error, 'error');
              setFr('');
              setEn('');
              toast('Catégorie créée');
              router.refresh();
            })
          }
        >
          <Plus className="size-4" aria-hidden />
          Ajouter
        </Button>
      </div>
    </Card>
  );
}
