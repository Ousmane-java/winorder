'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { deleteProduct, saveProduct, saveProductGroups } from '@/app/actions/admin/catalog';
import type { AdminCategory, AdminGroup, AdminLink, AdminProductRow } from '@/lib/data/admin-catalog';
import { getDict } from '@/i18n/dictionaries';
import { loc } from '@/i18n/config';
import { centsToInput, cn, parseEuroToCents } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/field';
import { Card } from './ui';
import { ImageUpload } from './image-upload';
import { useToast } from './toast';

const ALLERGENS = Object.keys(getDict('fr').allergens);

type Props = {
  slug: string;
  role: 'operator' | 'manager';
  categories: AdminCategory[];
  groups: AdminGroup[];
  product: AdminProductRow | null;
  links: AdminLink[];
  defaultCategoryId?: string;
};

export function ProductEditor({ slug, role, categories, groups, product, links: initialLinks, defaultCategoryId }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const isNew = !product;
  const dict = getDict('fr');

  const [categoryId, setCategoryId] = useState(product?.categoryId ?? defaultCategoryId ?? categories[0]?.id ?? '');
  const [nameFr, setNameFr] = useState(product?.name.fr ?? '');
  const [nameEn, setNameEn] = useState(product?.name.en ?? '');
  const [descFr, setDescFr] = useState(product?.description.fr ?? '');
  const [descEn, setDescEn] = useState(product?.description.en ?? '');
  const [price, setPrice] = useState(product ? centsToInput(product.priceCents) : '');
  const [hasMenu, setHasMenu] = useState(product?.menuExtraCents != null);
  const [menuExtra, setMenuExtra] = useState(product?.menuExtraCents != null ? centsToInput(product.menuExtraCents) : '3,50');
  const [imageUrl, setImageUrl] = useState(product?.imageUrl ?? null);
  const [featured, setFeatured] = useState(product?.isFeatured ?? false);
  const [available, setAvailable] = useState(product?.isAvailable ?? true);
  const [allergens, setAllergens] = useState<string[]>(product?.allergens ?? []);
  const [ingredients, setIngredients] = useState(product?.ingredients ?? []);
  const [links, setLinks] = useState<AdminLink[]>(initialLinks);
  const [error, setError] = useState<string | null>(null);

  const groupById = new Map(groups.map((g) => [g.id, g]));
  const unlinked = groups.filter((g) => !links.some((l) => l.groupId === g.id));

  const submit = () => {
    setError(null);
    const cents = parseEuroToCents(price);
    const extra = hasMenu ? parseEuroToCents(menuExtra) : null;
    if (!nameFr.trim()) return setError('Le nom du produit est obligatoire.');
    if (cents === null) return setError('Le prix est invalide (ex. 8,50).');
    if (hasMenu && extra === null) return setError('Le supplément du menu est invalide (ex. 3,50).');
    if (!categoryId) return setError('Choisis une catégorie.');

    start(async () => {
      const res = await saveProduct(slug, {
        id: product?.id,
        categoryId,
        name: { fr: nameFr, en: nameEn || undefined },
        description: { fr: descFr, en: descEn || undefined },
        priceCents: cents,
        menuExtraCents: extra,
        imageUrl,
        allergens,
        isFeatured: featured,
        isAvailable: available,
        ingredients: ingredients.filter((i) => i.fr.trim()).map((i) => ({ key: i.key, fr: i.fr.trim(), en: i.en?.trim() || undefined })),
      });
      if (!res.ok) return setError(res.error);
      if (role === 'operator') {
        const linked = await saveProductGroups(slug, res.id, links);
        if (!linked.ok) return setError(linked.error);
      }
      toast(isNew ? 'Produit créé' : 'Produit enregistré');
      if (isNew) router.replace(`/admin/${slug}/catalog/products/${res.id}`);
      else router.refresh();
    });
  };

  const remove = () => {
    if (!product || !window.confirm(`Supprimer « ${product.name.fr} » ?`)) return;
    start(async () => {
      const res = await deleteProduct(slug, product.id);
      if (!res.ok) return toast(res.error, 'error');
      toast('Produit supprimé');
      router.replace(`/admin/${slug}/catalog`);
    });
  };

  const updateLink = (groupId: string, change: Partial<AdminLink>) =>
    setLinks((list) => list.map((l) => (l.groupId === groupId ? { ...l, ...change } : l)));
  const moveLink = (i: number, dir: -1 | 1) =>
    setLinks((list) => {
      const next = [...list];
      const j = i + dir;
      if (j < 0 || j >= next.length) return list;
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  return (
    <div className="space-y-6 pb-28">
      <Link href={`/admin/${slug}/catalog`} className="inline-flex items-center gap-2 text-sm font-bold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        Retour au catalogue
      </Link>
      <h2 className="text-2xl font-extrabold tracking-tight">{isNew ? 'Nouveau produit' : product.name.fr}</h2>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card title="Informations">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nom (français)" htmlFor="p-name-fr">
                <Input id="p-name-fr" value={nameFr} onChange={(e) => setNameFr(e.target.value)} maxLength={80} />
              </Field>
              <Field label="Nom (anglais)" hint="Facultatif" htmlFor="p-name-en">
                <Input id="p-name-en" value={nameEn} onChange={(e) => setNameEn(e.target.value)} maxLength={80} />
              </Field>
              <Field label="Description (français)" htmlFor="p-desc-fr">
                <Textarea id="p-desc-fr" value={descFr} onChange={(e) => setDescFr(e.target.value)} maxLength={300} rows={3} />
              </Field>
              <Field label="Description (anglais)" hint="Facultatif" htmlFor="p-desc-en">
                <Textarea id="p-desc-en" value={descEn} onChange={(e) => setDescEn(e.target.value)} maxLength={300} rows={3} />
              </Field>
              <Field label="Catégorie" htmlFor="p-cat">
                <Select id="p-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {loc(c.name, 'fr')}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </Card>

          <Card title="Prix et menu">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Prix (€)" htmlFor="p-price">
                <Input id="p-price" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="8,50" className="max-w-40" />
              </Field>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-sm font-semibold">Proposer en menu</span>
                  <Switch label="Proposer en menu" checked={hasMenu} onChange={setHasMenu} />
                </div>
                {hasMenu ? (
                  <Field label="Supplément du menu (€)" hint="Avec frites et boisson" htmlFor="p-menu">
                    <Input id="p-menu" value={menuExtra} onChange={(e) => setMenuExtra(e.target.value)} inputMode="decimal" className="max-w-40" />
                  </Field>
                ) : (
                  <p className="text-sm text-muted">Le client pourra aussi choisir « En menu » (produit + frites + boisson).</p>
                )}
              </div>
            </div>
          </Card>

          <Card title="Ingrédients retirables" description="Le client pourra choisir « Sans … » (gratuit). Ex. oignon, cornichon, cheddar.">
            <div className="space-y-2">
              {ingredients.map((ing, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input aria-label="Ingrédient (français)" placeholder="Oignon" value={ing.fr} onChange={(e) => setIngredients((l) => l.map((x, j) => (j === i ? { ...x, fr: e.target.value } : x)))} maxLength={40} />
                  <Input aria-label="Ingrédient (anglais)" placeholder="Onion" value={ing.en ?? ''} onChange={(e) => setIngredients((l) => l.map((x, j) => (j === i ? { ...x, en: e.target.value } : x)))} maxLength={40} />
                  <button type="button" aria-label="Supprimer" onClick={() => setIngredients((l) => l.filter((_, j) => j !== i))} className="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              ))}
              {ingredients.length < 12 && (
                <button type="button" onClick={() => setIngredients((l) => [...l, { key: '', fr: '' }])} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-accent hover:bg-accent-soft">
                  <Plus className="size-4" aria-hidden />
                  Ajouter un ingrédient
                </button>
              )}
            </div>
          </Card>

          <Card
            title="Choix proposés au client"
            description={role === 'operator' ? 'Groupes d’options (viandes, sauces…). La règle du groupe s’applique, sauf si tu la personnalises pour ce produit.' : 'Les règles de choix sont réglées par Winorder. Tu peux modifier les options elles-mêmes dans « Groupes d’options ».'}
          >
            {links.length === 0 && <p className="text-sm text-muted">Aucun groupe d’options : le produit s’ajoute directement au panier.</p>}
            <ul className="space-y-3">
              {links.map((link, i) => {
                const group = groupById.get(link.groupId);
                if (!group) return null;
                const custom = link.min !== null || link.max !== null || link.free !== null;
                const eff = { min: link.min ?? group.min, max: link.max ?? group.max, free: link.free ?? group.freeCount };
                return (
                  <li key={link.groupId} className="rounded-card border border-line bg-bg p-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold">{loc(group.name, 'fr')}</p>
                        <p className="text-sm text-muted">
                          {eff.min === eff.max ? `Exactement ${eff.max}` : `De ${eff.min} à ${eff.max}`}
                          {eff.free > 0 && ` · ${eff.free} offert${eff.free > 1 ? 's' : ''}`}
                          {' · '}
                          {custom ? <span className="font-bold text-warn">règle personnalisée</span> : 'règle du groupe'}
                        </p>
                      </div>
                      {role === 'operator' ? (
                        <>
                          <label className="flex items-center gap-2 text-sm font-semibold">
                            <Switch label="Seulement en menu" checked={link.menuOnly} onChange={(c) => updateLink(link.groupId, { menuOnly: c })} />
                            Menu seulement
                          </label>
                          <div className="flex items-center">
                            <button type="button" aria-label="Monter" disabled={i === 0} onClick={() => moveLink(i, -1)} className="grid size-9 place-items-center rounded-full text-muted hover:bg-ink/[0.06] disabled:opacity-30"><ArrowUp className="size-4" aria-hidden /></button>
                            <button type="button" aria-label="Descendre" disabled={i === links.length - 1} onClick={() => moveLink(i, 1)} className="grid size-9 place-items-center rounded-full text-muted hover:bg-ink/[0.06] disabled:opacity-30"><ArrowDown className="size-4" aria-hidden /></button>
                            <button type="button" aria-label="Retirer le groupe" onClick={() => setLinks((l) => l.filter((x) => x.groupId !== link.groupId))} className="grid size-9 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger"><Trash2 className="size-4" aria-hidden /></button>
                          </div>
                        </>
                      ) : (
                        link.menuOnly && <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold text-accent">Menu seulement</span>
                      )}
                    </div>
                    {role === 'operator' && (
                      <div className="mt-3 border-t border-line pt-3">
                        {custom ? (
                          <div className="flex flex-wrap items-end gap-3">
                            <NumberField label="Minimum" value={eff.min} onChange={(v) => updateLink(link.groupId, { min: v })} min={0} />
                            <NumberField label="Maximum" value={eff.max} onChange={(v) => updateLink(link.groupId, { max: v })} min={1} />
                            <NumberField label="Offerts" value={eff.free} onChange={(v) => updateLink(link.groupId, { free: v })} min={0} />
                            <button type="button" onClick={() => updateLink(link.groupId, { min: null, max: null, free: null })} className="rounded-full px-3.5 py-2 text-sm font-bold text-accent hover:bg-accent-soft">
                              Revenir à la règle du groupe
                            </button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => updateLink(link.groupId, { min: group.min, max: group.max, free: group.freeCount })} className="rounded-full border border-line px-3.5 py-1.5 text-sm font-bold transition hover:border-ink/30">
                            Personnaliser la règle pour ce produit
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {role === 'operator' && unlinked.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-muted">Ajouter un groupe :</span>
                {unlinked.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setLinks((l) => [...l, { groupId: g.id, menuOnly: false, min: null, max: null, free: null }])}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-bold transition hover:border-accent hover:text-accent"
                  >
                    <Plus className="size-3.5" aria-hidden />
                    {loc(g.name, 'fr')}
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Photo">
            <ImageUpload slug={slug} value={imageUrl} onChange={setImageUrl} label="Photo du produit" hint="La photo fait vendre" />
          </Card>
          <Card title="Visibilité">
            <div className="space-y-4">
              <label className="flex items-center justify-between gap-4">
                <span>
                  <span className="block font-bold">Disponible</span>
                  <span className="text-sm text-muted">Désactive pour une rupture</span>
                </span>
                <Switch label="Disponible" checked={available} onChange={setAvailable} />
              </label>
              <label className="flex items-center justify-between gap-4">
                <span>
                  <span className="block font-bold">Parmi les plus commandés</span>
                  <span className="text-sm text-muted">En haut de la page d’accueil</span>
                </span>
                <Switch label="Parmi les plus commandés" checked={featured} onChange={setFeatured} />
              </label>
            </div>
          </Card>
          <Card title="Allergènes">
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => {
                const on = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setAllergens((l) => (on ? l.filter((x) => x !== a) : [...l, a]))}
                    className={cn('rounded-full border px-3 py-1.5 text-sm font-semibold transition', on ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:border-ink/30')}
                  >
                    {dict.allergens[a]}
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
          {error ? (
            <p role="alert" className="mr-auto text-sm font-bold text-danger">{error}</p>
          ) : (
            <span className="mr-auto" />
          )}
          {!isNew && (
            <Button variant="ghost" onClick={remove} disabled={pending} className="text-danger hover:bg-danger-soft">
              <Trash2 className="size-4" aria-hidden />
              Supprimer
            </Button>
          )}
          <Button onClick={submit} loading={pending}>
            {isNew ? 'Créer le produit' : 'Enregistrer'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function NumberField({ label, value, onChange, min }: { label: string; value: number; onChange: (v: number) => void; min: number }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">{label}</span>
      <Input type="number" inputMode="numeric" min={min} max={20} value={value} onChange={(e) => onChange(Math.min(20, Math.max(min, Math.floor(Number(e.target.value) || 0))))} className="h-10 w-24" />
    </label>
  );
}
