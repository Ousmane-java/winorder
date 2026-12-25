'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { applyGroupToCategory, deleteProduct, saveProduct, saveProductGroups, setProductImage } from '@/app/actions/admin/catalog';
import type { AdminCategory, AdminGroup, AdminLink, AdminProductRow } from '@/lib/data/admin-catalog';
import { getDict } from '@/i18n/dictionaries';
import { loc } from '@/i18n/config';
import { centsToInput, cn, parseEuroToCents } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/field';
import { Card } from './ui';
import { ImageUpload } from './image-upload';
import { ChoiceRule } from './choice-rule';
import { useToast } from './toast';

const ALLERGENS = Object.keys(getDict('fr').allergens);

type Props = {
  slug: string;
  categories: AdminCategory[];
  groups: AdminGroup[];
  product: AdminProductRow | null;
  links: AdminLink[];
  defaultCategoryId?: string;
};

export function ProductEditor({ slug, categories, groups, product, links: initialLinks, defaultCategoryId }: Props) {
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
  const [originFr, setOriginFr] = useState(product?.origin.fr ?? '');
  const [originEn, setOriginEn] = useState(product?.origin.en ?? '');
  const [price, setPrice] = useState(product ? centsToInput(product.priceCents) : '');
  const [hasMenu, setHasMenu] = useState(product?.menuExtraCents != null);
  const [menuExtra, setMenuExtra] = useState(product?.menuExtraCents != null ? centsToInput(product.menuExtraCents) : '3,50');
  const [imageUrl, setImageUrl] = useState(product?.imageUrl ?? null);
  const [featured, setFeatured] = useState(product?.isFeatured ?? false);
  const [available, setAvailable] = useState(product?.isAvailable ?? true);
  const [allergens, setAllergens] = useState<string[]>(product?.allergens ?? []);
  const [noAllergen, setNoAllergen] = useState((product?.allergensDeclared ?? false) && (product?.allergens.length ?? 0) === 0);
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
        allergensDeclared: allergens.length > 0 || noAllergen,
        isFeatured: featured,
        isAvailable: available,
        ingredients: ingredients.filter((i) => i.fr.trim()).map((i) => ({ key: i.key, fr: i.fr.trim(), en: i.en?.trim() || undefined })),
        origin: { fr: originFr.trim(), en: originEn.trim() || undefined },
      });
      if (!res.ok) return setError(res.error);
      const linked = await saveProductGroups(slug, res.id, links);
      if (!linked.ok) return setError(linked.error);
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

          <Card title="Origine de la viande" description="Obligatoire en restauration, y compris à emporter : indique d’où vient la viande (ex. « Bœuf : France »). Affichée sur ton site. Laisse vide pour un produit sans viande.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Origine (français)" htmlFor="p-origin-fr">
                <Input id="p-origin-fr" value={originFr} onChange={(e) => setOriginFr(e.target.value)} maxLength={100} placeholder="Bœuf : France" />
              </Field>
              <Field label="Origine (anglais)" hint="Facultatif" htmlFor="p-origin-en">
                <Input id="p-origin-en" value={originEn} onChange={(e) => setOriginEn(e.target.value)} maxLength={100} placeholder="Beef: France" />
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
            description="Les étapes de la commande : viandes, sauces, boisson… Pour chaque choix, tu décides s’il est obligatoire et combien le client peut en prendre."
          >
            {links.length === 0 && <p className="text-sm text-muted">Aucun choix : le produit s’ajoute directement au panier.</p>}
            <ul className="space-y-3">
              {links.map((link, i) => {
                const group = groupById.get(link.groupId);
                if (!group) return null;
                return (
                  <ChoiceRule
                    key={link.groupId}
                    link={link}
                    group={group}
                    first={i === 0}
                    last={i === links.length - 1}
                    categoryName={categories.find((c) => c.id === categoryId)?.name.fr ?? null}
                    pricesHref={`/admin/${slug}/catalog/groups`}
                    onChange={(change) => updateLink(link.groupId, change)}
                    onMove={(dir) => moveLink(i, dir)}
                    onRemove={() => setLinks((l) => l.filter((x) => x.groupId !== link.groupId))}
                    onApplyToCategory={
                      isNew
                        ? null
                        : async () => {
                            const saved = await saveProductGroups(slug, product.id, links);
                            if (!saved.ok) return toast(saved.error, 'error');
                            const res = await applyGroupToCategory(slug, product.id, link);
                            if (!res.ok) return toast(res.error, 'error');
                            toast(res.count > 0 ? `Règle appliquée à ${res.count} autre${res.count > 1 ? 's' : ''} produit${res.count > 1 ? 's' : ''} de la catégorie` : 'Aucun autre produit dans cette catégorie');
                            router.refresh();
                          }
                    }
                  />
                );
              })}
            </ul>
            {unlinked.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-muted">Ajouter un choix :</span>
                {unlinked.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setLinks((l) => [...l, { groupId: g.id, menuOnly: false, min: null, max: null, free: null, repeat: null }])}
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
            <ImageUpload
              slug={slug}
              value={imageUrl}
              onChange={async (url) => {
                setImageUrl(url);
                // produit déjà créé : la photo est appliquée sur le site tout de suite, sans attendre « Enregistrer »
                if (!product) return;
                const res = await setProductImage(slug, product.id, url);
                if (!res.ok) return toast(res.error, 'error');
                toast(url ? 'Photo appliquée sur le site' : 'Photo retirée du site');
                router.refresh();
              }}
              label="Photo du produit"
              hint="La photo fait vendre"
            />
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
                    onClick={() => {
                      setNoAllergen(false);
                      setAllergens((l) => (on ? l.filter((x) => x !== a) : [...l, a]));
                    }}
                    className={cn('rounded-full border px-3 py-1.5 text-sm font-semibold transition', on ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:border-ink/30')}
                  >
                    {dict.allergens[a]}
                  </button>
                );
              })}
            </div>
            <label className="mt-4 flex items-start gap-3 border-t border-line pt-4">
              <input
                type="checkbox"
                checked={noAllergen}
                onChange={(e) => {
                  setNoAllergen(e.target.checked);
                  if (e.target.checked) setAllergens([]);
                }}
                className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]"
              />
              <span className="font-bold">Ce produit ne contient aucun de ces 14 allergènes</span>
            </label>
            {!noAllergen && allergens.length === 0 && (
              <p role="status" className="mt-3 rounded-[10px] bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">
                Non renseigné : ton site affiche « demande à l’équipe avant de commander ».
              </p>
            )}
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
