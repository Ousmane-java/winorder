'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { applyGroupToCategory, saveProductGroups } from '@/app/actions/admin/catalog';
import type { AdminCategory, AdminGroup, AdminLink, AdminProductRow } from '@/lib/data/admin-catalog';
import { loc } from '@/i18n/config';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from './ui';
import { ChoiceRule, effectiveRule, ruleSummary } from './choice-rule';
import { useToast } from './toast';

type Selected = { productId: string; groupId: string } | null;

/**
 * Vue d'ensemble des règles de choix de toute la carte : une ligne par produit, une colonne par choix
 * (sauces, sauce des frites, boisson…). On lit tout d'un coup d'œil et on corrige sans ouvrir 40 fiches.
 */
export function RulesBoard({
  slug,
  categories,
  products,
  groups,
  links: initialLinks,
}: {
  slug: string;
  categories: AdminCategory[];
  products: AdminProductRow[];
  groups: AdminGroup[];
  links: Record<string, AdminLink[]>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [links, setLinks] = useState(initialLinks);
  const [selected, setSelected] = useState<Selected>(null);
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const update = (productId: string, groupId: string, change: Partial<AdminLink>) => {
    setLinks((all) => ({ ...all, [productId]: (all[productId] ?? []).map((l) => (l.groupId === groupId ? { ...l, ...change } : l)) }));
    setDirty((d) => new Set(d).add(productId));
  };

  const save = async (productId: string): Promise<boolean> => {
    const res = await saveProductGroups(slug, productId, links[productId] ?? []);
    if (!res.ok) {
      toast(res.error, 'error');
      return false;
    }
    setDirty((d) => {
      const next = new Set(d);
      next.delete(productId);
      return next;
    });
    return true;
  };

  const sel = selected ? { link: links[selected.productId]?.find((l) => l.groupId === selected.groupId), group: groupById.get(selected.groupId), product: productById.get(selected.productId) } : null;

  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-[15px] text-muted">
        Toutes les règles de choix de ta carte, en un coup d’œil : obligatoire ou facultatif, combien sont inclus dans le prix, combien le client peut en prendre. Clique sur une case pour la régler.
      </p>

      {categories.map((cat) => {
        const rows = products.filter((p) => p.categoryId === cat.id && (links[p.id]?.length ?? 0) > 0);
        if (rows.length === 0) return null;
        const colIds = groups.map((g) => g.id).filter((gid) => rows.some((p) => links[p.id]?.some((l) => l.groupId === gid)));
        return (
          <Card key={cat.id} title={loc(cat.name, 'fr')} padded={false}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs font-bold uppercase tracking-wide text-muted">
                    <th className="px-5 py-2.5">Produit</th>
                    {colIds.map((gid) => (
                      <th key={gid} className="px-3 py-2.5">{loc(groupById.get(gid)!.name, 'fr')}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap px-5 py-2.5 font-bold">
                        {loc(p.name, 'fr')}
                        {dirty.has(p.id) && <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-xs font-bold text-warn">non enregistré</span>}
                      </td>
                      {colIds.map((gid) => {
                        const link = links[p.id]?.find((l) => l.groupId === gid);
                        const group = groupById.get(gid)!;
                        const active = selected?.productId === p.id && selected.groupId === gid;
                        return (
                          <td key={gid} className="px-3 py-1.5 align-middle">
                            {link ? (
                              <button
                                type="button"
                                onClick={() => setSelected(active ? null : { productId: p.id, groupId: gid })}
                                aria-pressed={active}
                                className={cn(
                                  'w-full rounded-[10px] border px-2.5 py-1.5 text-left text-[13px] leading-tight transition',
                                  active ? 'border-accent bg-accent-soft' : 'border-line hover:border-ink/30',
                                  link.menuOnly && 'border-dashed',
                                )}
                              >
                                {ruleSummary(effectiveRule(link, group))}
                                {link.menuOnly && <span className="block text-xs text-muted">menu seulement</span>}
                              </button>
                            ) : (
                              <span className="px-2.5 text-muted">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })}

      {sel?.link && sel.group && sel.product && selected && (
        <div className="sticky bottom-4 z-20 rounded-card border border-accent/40 bg-surface p-1 shadow-xl">
          <p className="px-4 pt-3 text-sm font-bold">{loc(sel.product.name, 'fr')}</p>
          <ul>
            <ChoiceRule
              link={sel.link}
              group={sel.group}
              first
              last
              categoryName={loc(categories.find((c) => c.id === sel.product!.categoryId)?.name ?? { fr: '' }, 'fr') || null}
              pricesHref={`/admin/${slug}/catalog/groups`}
              onChange={(change) => update(selected.productId, selected.groupId, change)}
              onMove={() => {}}
              onRemove={() => {
                setLinks((all) => ({ ...all, [selected.productId]: (all[selected.productId] ?? []).filter((l) => l.groupId !== selected.groupId) }));
                setDirty((d) => new Set(d).add(selected.productId));
                setSelected(null);
              }}
              onApplyToCategory={async () => {
                if (!(await save(selected.productId))) return;
                const res = await applyGroupToCategory(slug, selected.productId, sel.link!);
                if (!res.ok) return toast(res.error, 'error');
                toast(res.count > 0 ? `Règle appliquée à ${res.count} autre${res.count > 1 ? 's' : ''} produit${res.count > 1 ? 's' : ''} de la catégorie` : 'Aucun autre produit dans cette catégorie');
                router.refresh();
              }}
            />
          </ul>
          <div className="flex justify-end gap-2 px-4 pb-3">
            <Button variant="secondary" onClick={() => setSelected(null)}>Fermer</Button>
            <Button
              loading={saving}
              disabled={!dirty.has(selected.productId)}
              onClick={async () => {
                setSaving(true);
                const ok = await save(selected.productId);
                setSaving(false);
                if (ok) {
                  toast('Règles enregistrées');
                  router.refresh();
                }
              }}
            >
              Enregistrer ce produit
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
