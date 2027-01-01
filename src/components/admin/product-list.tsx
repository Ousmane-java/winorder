'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Copy, Pencil, Plus, Search, Star, Trash2 } from 'lucide-react';
import { declareNoAllergen, deleteProduct, duplicateProduct, moveProduct, setProductFlag, setProductPrice } from '@/app/actions/admin/catalog';
import type { AdminCategory, AdminProductRow } from '@/lib/data/admin-catalog';
import { loc } from '@/i18n/config';
import { centsToInput, cn, formatPrice, parseEuroToCents } from '@/lib/utils';
import { resolveVisual } from '@/lib/visuals';
import { ItemImage } from '@/components/site/item-image';
import { buttonClasses } from '@/components/ui/button';
import { Badge, Switch } from '@/components/ui/field';
import { EmptyState } from './ui';
import { useToast } from './toast';

export function ProductList({
  slug,
  categories,
  products: initial,
}: {
  slug: string;
  categories: AdminCategory[];
  products: AdminProductRow[];
}) {
  const toast = useToast();
  const router = useRouter();
  const [products, setProducts] = useState(initial);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [onlyUnknown, setOnlyUnknown] = useState(false);

  const q = query.trim().toLowerCase();
  const unknown = products.filter((p) => !p.allergensDeclared).length;
  const reviewing = onlyUnknown && unknown > 0;
  const filtering = !!q || reviewing;
  const visible = useMemo(() => {
    const list = q ? products.filter((p) => loc(p.name, 'fr').toLowerCase().includes(q) || loc(p.name, 'en').toLowerCase().includes(q)) : products;
    return reviewing ? list.filter((p) => !p.allergensDeclared) : list;
  }, [products, q, reviewing]);

  const patch = (id: string, change: Partial<AdminProductRow>) =>
    setProducts((list) => list.map((p) => (p.id === id ? { ...p, ...change } : p)));

  const flag = async (p: AdminProductRow, field: 'is_available' | 'is_featured', value: boolean) => {
    const key = field === 'is_available' ? 'isAvailable' : 'isFeatured';
    patch(p.id, { [key]: value });
    const res = await setProductFlag(slug, p.id, field, value);
    if (!res.ok) {
      patch(p.id, { [key]: !value });
      toast(res.error, 'error');
    } else if (field === 'is_available') {
      const also = res.synced > 0 ? ` (et ${res.synced} même choix dans les menus ou la carte)` : '';
      toast(value ? `${loc(p.name, 'fr')} : de nouveau disponible${also}` : `${loc(p.name, 'fr')} : mis en rupture${also}`);
      if (res.synced > 0) router.refresh();
    }
  };

  const savePrice = async (p: AdminProductRow) => {
    setEditing(null);
    const cents = parseEuroToCents(draft);
    if (cents === null) {
      toast('Prix invalide.', 'error');
      return;
    }
    if (cents === p.priceCents) return;
    const before = p.priceCents;
    patch(p.id, { priceCents: cents });
    const res = await setProductPrice(slug, p.id, cents);
    if (!res.ok) {
      patch(p.id, { priceCents: before });
      toast(res.error, 'error');
    } else toast('Prix mis à jour');
  };

  const noAllergen = async (p: AdminProductRow) => {
    patch(p.id, { allergensDeclared: true });
    const res = await declareNoAllergen(slug, p.id);
    if (!res.ok) {
      patch(p.id, { allergensDeclared: false });
      toast(res.error, 'error');
    } else toast(`${loc(p.name, 'fr')} : aucun des 14 allergènes`);
  };

  const move = async (p: AdminProductRow, dir: 'up' | 'down') => {
    const res = await moveProduct(slug, p.id, dir);
    if (!res.ok) return toast(res.error, 'error');
    router.refresh();
  };

  const remove = async (p: AdminProductRow) => {
    if (!window.confirm(`Supprimer « ${loc(p.name, 'fr')} » ? Les anciennes commandes gardent leur historique.`)) return;
    const res = await deleteProduct(slug, p.id);
    if (!res.ok) return toast(res.error, 'error');
    setProducts((list) => list.filter((x) => x.id !== p.id));
    toast('Produit supprimé');
  };

  const duplicate = async (p: AdminProductRow) => {
    const res = await duplicateProduct(slug, p.id);
    if (!res.ok) return toast(res.error, 'error');
    router.push(`/admin/${slug}/catalog/products/${res.id}`);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 flex-1 sm:max-w-sm">
          <span className="sr-only">Rechercher un produit</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un produit…"
            className="h-11 w-full rounded-[10px] border border-line bg-surface pl-10 pr-3 text-[15px] focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
          />
        </label>
        <Link href={`/admin/${slug}/catalog/products/new`} className={cn(buttonClasses('primary', 'md'), 'ml-auto')}>
          <Plus className="size-4" aria-hidden />
          Ajouter un produit
        </Link>
      </div>

      {unknown > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-warn/35 bg-warn-soft px-4 py-3">
          <p className="min-w-0 flex-1 basis-60 text-sm font-semibold text-warn">
            {unknown} produit{unknown > 1 ? 's' : ''} sans allergènes renseignés : vos clients voient « demandez à l’équipe ».
          </p>
          <button type="button" aria-pressed={reviewing} onClick={() => setOnlyUnknown((v) => !v)} className={buttonClasses('secondary', 'sm')}>
            {reviewing ? 'Voir toute la carte' : 'Les renseigner'}
          </button>
        </div>
      )}

      {categories.length === 0 && (
        <EmptyState title="Aucune catégorie" text="Créez d’abord une catégorie (Tacos, Burgers, Boissons…) dans l’onglet Catégories." />
      )}

      {categories.map((cat) => {
        const rows = visible.filter((p) => p.categoryId === cat.id);
        if (filtering && rows.length === 0) return null;
        return (
          <section key={cat.id} aria-label={loc(cat.name, 'fr')}>
            <div className="mb-3 flex items-center gap-3">
              <h2 className="text-lg font-extrabold">{loc(cat.name, 'fr')}</h2>
              <Badge>{rows.length}</Badge>
              {!cat.isActive && <Badge tone="warn">Masquée sur le site</Badge>}
              <Link
                href={`/admin/${slug}/catalog/products/new?category=${cat.id}`}
                className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-accent transition hover:bg-accent-soft"
              >
                <Plus className="size-4" aria-hidden />
                Ajouter
              </Link>
            </div>
            {rows.length === 0 ? (
              <p className="rounded-card border border-dashed border-line px-4 py-6 text-center text-sm text-muted">Aucun produit dans cette catégorie.</p>
            ) : (
              <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
                {rows.map((p, i) => (
                  <li key={p.id} className={cn('group flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3', !p.isAvailable && 'bg-ink/[0.025]')}>
                    <div className="flex flex-col opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 max-sm:hidden">
                      <button type="button" aria-label="Monter" disabled={i === 0 || filtering} onClick={() => move(p, 'up')} className="grid size-5 place-items-center rounded text-muted hover:text-ink disabled:opacity-25">
                        <ArrowUp className="size-3.5" aria-hidden />
                      </button>
                      <button type="button" aria-label="Descendre" disabled={i === rows.length - 1 || filtering} onClick={() => move(p, 'down')} className="grid size-5 place-items-center rounded text-muted hover:text-ink disabled:opacity-25">
                        <ArrowDown className="size-3.5" aria-hidden />
                      </button>
                    </div>

                    <ItemImage
                      src={p.imageUrl}
                      visual={resolveVisual({ name: p.name, of: 'product', parent: categories.find((c) => c.id === p.categoryId)?.name })}
                      className="size-14 shrink-0 rounded-[10px]"
                    />
                    <div className="min-w-0 flex-1 basis-40">
                      <Link href={`/admin/${slug}/catalog/products/${p.id}`} className={cn('block truncate text-[15px] font-bold hover:text-accent', !p.isAvailable && 'text-muted line-through decoration-1')}>
                        {loc(p.name, 'fr')}
                      </Link>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                        {p.menuExtraCents != null && <span>Menu +{formatPrice(p.menuExtraCents)}</span>}
                        {p.groupCount > 0 && <span>{p.groupCount} choix à faire</span>}
                        {!p.allergensDeclared && <Badge tone="warn">Allergènes à renseigner</Badge>}
                      </p>
                      {reviewing && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Link href={`/admin/${slug}/catalog/products/${p.id}`} className={buttonClasses('secondary', 'sm')}>
                            Cocher les allergènes
                          </Link>
                          <button type="button" onClick={() => noAllergen(p)} className={buttonClasses('secondary', 'sm')}>
                            Aucun des 14
                          </button>
                        </div>
                      )}
                    </div>

                    {editing === p.id ? (
                      <input
                        autoFocus
                        value={draft}
                        inputMode="decimal"
                        aria-label="Prix"
                        onChange={(e) => setDraft(e.target.value)}
                        onBlur={() => savePrice(p)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                          if (e.key === 'Escape') setEditing(null);
                        }}
                        className="h-10 w-24 rounded-[10px] border border-accent bg-surface px-3 text-right text-[15px] font-bold tabular-nums focus:outline-none focus:ring-4 focus:ring-accent/15"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(p.id);
                          setDraft(centsToInput(p.priceCents));
                        }}
                        aria-label={`Modifier le prix de ${loc(p.name, 'fr')}`}
                        className="h-10 min-w-24 rounded-[10px] border border-transparent px-3 text-right text-[15px] font-bold tabular-nums transition hover:border-line hover:bg-bg"
                      >
                        {formatPrice(p.priceCents)}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => flag(p, 'is_featured', !p.isFeatured)}
                      aria-pressed={p.isFeatured}
                      aria-label={p.isFeatured ? 'Retirer des plus commandés' : 'Mettre dans les plus commandés'}
                      title="Afficher dans « Les plus commandés »"
                      className={cn('grid size-10 place-items-center rounded-full transition hover:bg-ink/[0.06]', p.isFeatured ? 'text-warn' : 'text-ink/25')}
                    >
                      <Star className={cn('size-5', p.isFeatured && 'fill-current')} aria-hidden />
                    </button>

                    <label className="flex items-center gap-2.5 text-sm font-semibold">
                      <Switch label={`Disponible : ${loc(p.name, 'fr')}`} checked={p.isAvailable} onChange={(v) => flag(p, 'is_available', v)} />
                      <span className={cn('w-20', p.isAvailable ? 'text-ok' : 'text-danger')}>{p.isAvailable ? 'Disponible' : 'En rupture'}</span>
                    </label>

                    <div className="flex items-center">
                      <Link href={`/admin/${slug}/catalog/products/${p.id}`} aria-label="Modifier" className="grid size-10 place-items-center rounded-full text-muted transition hover:bg-ink/[0.06] hover:text-ink">
                        <Pencil className="size-4" aria-hidden />
                      </Link>
                      <button type="button" onClick={() => duplicate(p)} aria-label="Dupliquer" className="grid size-10 place-items-center rounded-full text-muted transition hover:bg-ink/[0.06] hover:text-ink">
                        <Copy className="size-4" aria-hidden />
                      </button>
                      <button type="button" onClick={() => remove(p)} aria-label="Supprimer" className="grid size-10 place-items-center rounded-full text-muted transition hover:bg-danger-soft hover:text-danger">
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
