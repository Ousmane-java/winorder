'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { deleteGroup, saveGroup, setOptionAvailable, setOptionImage, type GroupInput } from '@/app/actions/admin/catalog';
import type { AdminGroup } from '@/lib/data/admin-catalog';
import { loc } from '@/i18n/config';
import { centsToInput, cn, parseEuroToCents } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Switch } from '@/components/ui/field';
import { resolveVisual } from '@/lib/visuals';
import { isMeatGroupName } from '@/lib/legal/meat';
import { ThumbUpload } from './image-upload';
import { Card } from './ui';
import { useToast } from './toast';

type DraftOption = { id?: string; fr: string; en: string; price: string; isDefault: boolean; isAvailable: boolean; imageUrl: string | null; originFr: string; originEn: string };

export function GroupsEditor({ slug, groups }: { slug: string; groups: AdminGroup[] }) {
  const [creating, setCreating] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-[15px] text-muted">
          Un groupe regroupe des choix réutilisables (viandes, sauces…). Tu le règles une fois, puis tu le relies à plusieurs produits.
          La règle ci-dessous est celle par défaut : tu peux la changer pour un produit précis (ex. 2 sauces pour un tacos, 1 pour un burger) dans la fiche du produit.
        </p>
        <Button onClick={() => setCreating(true)} disabled={creating}>
          <Plus className="size-4" aria-hidden />
          Nouveau groupe
        </Button>
      </div>
      {creating && <GroupCard key="new" slug={slug} group={null} defaultOpen onDone={() => setCreating(false)} />}
      {groups.map((g) => (
        <GroupCard key={`${g.id}:${JSON.stringify(g.options)}:${g.min}:${g.max}:${g.freeCount}:${g.allowRepeat}:${g.name.fr}`} slug={slug} group={g} />
      ))}
      {groups.length === 0 && !creating && <Card><p className="text-sm text-muted">Aucun groupe d’options pour l’instant.</p></Card>}
    </div>
  );
}

function GroupCard({ slug, group, defaultOpen = false, onDone }: { slug: string; group: AdminGroup | null; defaultOpen?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(defaultOpen);
  const [fr, setFr] = useState(group?.name.fr ?? '');
  const [en, setEn] = useState(group?.name.en ?? '');
  const [min, setMin] = useState(group?.min ?? 0);
  const [max, setMax] = useState(group?.max ?? 1);
  const [free, setFree] = useState(group?.freeCount ?? 0);
  const [repeat, setRepeat] = useState(group?.allowRepeat ?? false);
  const [options, setOptions] = useState<DraftOption[]>(
    group?.options.map((o) => ({ id: o.id, fr: o.name.fr, en: o.name.en ?? '', price: centsToInput(o.priceCents), isDefault: o.isDefault, isAvailable: o.isAvailable, imageUrl: o.imageUrl, originFr: o.origin.fr, originEn: o.origin.en ?? '' })) ?? [],
  );

  const setOpt = (i: number, change: Partial<DraftOption>) => setOptions((l) => l.map((o, j) => (j === i ? { ...o, ...change } : o)));

  const save = () => {
    if (!fr.trim()) return toast('Donne un nom au groupe.', 'error');
    if (min > max) return toast('Le minimum ne peut pas dépasser le maximum.', 'error');
    const parsed: GroupInput['options'] = [];
    for (const o of options) {
      const cents = parseEuroToCents(o.price || '0');
      if (!o.fr.trim()) return toast('Chaque option doit avoir un nom.', 'error');
      if (cents === null) return toast(`Prix invalide pour « ${o.fr} ».`, 'error');
      parsed.push({ id: o.id, name: { fr: o.fr.trim(), en: o.en.trim() || undefined }, priceCents: cents, isDefault: o.isDefault, isAvailable: o.isAvailable, imageUrl: o.imageUrl, origin: { fr: o.originFr.trim(), en: o.originEn.trim() || undefined } });
    }
    start(async () => {
      const res = await saveGroup(slug, {
        id: group?.id,
        name: { fr: fr.trim(), en: en.trim() || undefined },
        rules: { min, max, freeCount: free, allowRepeat: repeat },
        options: parsed,
      });
      if (!res.ok) return toast(res.error, 'error');
      toast('Groupe enregistré');
      onDone?.();
      router.refresh();
    });
  };

  const remove = () => {
    if (!group || !window.confirm(`Supprimer le groupe « ${group.name.fr} » et ses options ? Les produits concernés perdront ce choix.`)) return;
    start(async () => {
      const res = await deleteGroup(slug, group.id);
      if (!res.ok) return toast(res.error, 'error');
      toast('Groupe supprimé');
      router.refresh();
    });
  };

  const toggleAvailable = async (i: number, value: boolean) => {
    const o = options[i]!;
    setOpt(i, { isAvailable: value });
    if (!o.id) return;
    const res = await setOptionAvailable(slug, o.id, value);
    if (!res.ok) {
      setOpt(i, { isAvailable: !value });
      toast(res.error, 'error');
    } else {
      const also = res.synced > 0 ? ` (et ${res.synced} même élément ailleurs sur la carte)` : '';
      toast(value ? `${o.fr} : de nouveau disponible${also}` : `${o.fr} : en rupture${also}`);
      if (res.synced > 0) router.refresh();
    }
  };

  const summary = group
    ? `${group.min === group.max ? `Exactement ${group.max}` : `De ${group.min} à ${group.max}`}${group.freeCount ? ` · ${group.freeCount} offert${group.freeCount > 1 ? 's' : ''}` : ''}${group.allowRepeat ? ' · répétition possible' : ''}`
    : 'Nouveau groupe';
  const outCount = group ? group.options.filter((o) => !o.isAvailable).length : 0;

  return (
    <section className="overflow-hidden rounded-card border border-line bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-extrabold">{group ? loc(group.name, 'fr') : 'Nouveau groupe'}</span>
          <span className="text-sm text-muted">
            {summary}
            {group && ` · ${group.options.length} option${group.options.length > 1 ? 's' : ''}`}
            {outCount > 0 && <span className="font-bold text-danger"> · {outCount} en rupture</span>}
          </span>
        </span>
        {group && <span className="text-sm font-semibold text-muted">Utilisé par {group.usedBy.length} produit{group.usedBy.length > 1 ? 's' : ''}</span>}
        <ChevronDown className={cn('size-5 text-muted transition', open && 'rotate-180')} aria-hidden />
      </button>

      {open && (
        <div className="space-y-6 border-t border-line px-5 py-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block"><span className="mb-1.5 block text-sm font-semibold">Nom (français)</span><Input value={fr} onChange={(e) => setFr(e.target.value)} maxLength={80} /></label>
            <label className="block"><span className="mb-1.5 block text-sm font-semibold">Nom (anglais)</span><Input value={en} onChange={(e) => setEn(e.target.value)} maxLength={80} /></label>
          </div>

          <div className="rounded-card border border-line bg-bg p-4">
            <p className="mb-3 text-sm font-bold">Règle de choix par défaut</p>
            <div className="flex flex-wrap items-end gap-4">
              <Num label="Minimum" value={min} onChange={setMin} min={0} />
              <Num label="Maximum" value={max} onChange={setMax} min={1} />
              <Num label="Offerts" value={free} onChange={setFree} min={0} />
              <label className="flex items-center gap-2.5 pb-2 text-sm font-semibold">
                <Switch label="Répétition possible" checked={repeat} onChange={setRepeat} />
                Même option plusieurs fois
              </label>
            </div>
            <p className="mt-3 text-sm text-muted">
              « Offerts » : nombre de choix gratuits ; au-delà, le prix de chaque option s’applique. Minimum 0 = facultatif ; minimum 1 ou plus = le client doit choisir (ex. 2 sauces obligatoires).
            </p>
          </div>

          <div>
            <p className="mb-2 text-sm font-bold">Options</p>
            <div className="hidden grid-cols-[3rem_1.2fr_1.2fr_6.5rem_5rem_7rem_2.5rem] gap-3 px-1 pb-1 text-xs font-bold uppercase tracking-wide text-muted xl:grid">
              <span>Photo</span><span>Français</span><span>Anglais</span><span>Prix (€)</span><span>Par défaut</span><span>Disponible</span><span />
            </div>
            <ul className="space-y-2">
              {options.map((o, i) => (
                <li key={o.id ?? `new-${i}`} className={cn('grid items-center gap-3 xl:grid-cols-[3rem_1.2fr_1.2fr_6.5rem_5rem_7rem_2.5rem]', !o.isAvailable && 'opacity-70')}>
                  <ThumbUpload
                    slug={slug}
                    value={o.imageUrl}
                    onChange={async (url) => {
                      setOpt(i, { imageUrl: url });
                      if (!o.id) return; // nouvelle option : la photo est enregistrée avec le groupe
                      const res = await setOptionImage(slug, o.id, url);
                      if (!res.ok) return toast(res.error, 'error');
                      toast(url ? 'Photo appliquée sur le site' : 'Photo retirée du site');
                    }}
                    visual={resolveVisual({ name: { fr: o.fr }, of: 'option', parent: { fr } })}
                    label={o.fr || 'nouvelle option'}
                  />
                  <Input aria-label="Nom français" value={o.fr} onChange={(e) => setOpt(i, { fr: e.target.value })} maxLength={80} />
                  <Input aria-label="Nom anglais" placeholder="English" value={o.en} onChange={(e) => setOpt(i, { en: e.target.value })} maxLength={80} />
                  <Input aria-label="Prix" inputMode="decimal" value={o.price} onChange={(e) => setOpt(i, { price: e.target.value })} className="text-right tabular-nums" />
                  <div className="flex xl:justify-center"><Switch label="Coché par défaut" checked={o.isDefault} onChange={(c) => setOpt(i, { isDefault: c })} /></div>
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <Switch label={`Disponible : ${o.fr}`} checked={o.isAvailable} onChange={(c) => toggleAvailable(i, c)} />
                    <span className={o.isAvailable ? 'text-ok' : 'text-danger'}>{o.isAvailable ? 'Oui' : 'Rupture'}</span>
                  </label>
                  <button type="button" aria-label="Supprimer l’option" onClick={() => setOptions((l) => l.filter((_, j) => j !== i))} className="grid size-10 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                  {isMeatGroupName(fr) && (
                    <div className="grid gap-3 sm:grid-cols-2 xl:col-span-full xl:pl-[3.75rem]">
                      <Input aria-label={`Origine de ${o.fr || 'cette viande'} (français)`} placeholder="Origine (obligatoire) : ex. Bœuf : France" value={o.originFr} onChange={(e) => setOpt(i, { originFr: e.target.value })} maxLength={100} />
                      <Input aria-label={`Origine de ${o.fr || 'cette viande'} (anglais)`} placeholder="Origin (English, optional): e.g. Beef: France" value={o.originEn} onChange={(e) => setOpt(i, { originEn: e.target.value })} maxLength={100} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => setOptions((l) => [...l, { fr: '', en: '', price: '0,00', isDefault: false, isAvailable: true, imageUrl: null, originFr: '', originEn: '' }])} className="mt-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-bold text-accent hover:bg-accent-soft">
              <Plus className="size-4" aria-hidden />
              Ajouter une option
            </button>
          </div>

          {group && group.usedBy.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-bold">Utilisé par</p>
              <div className="flex flex-wrap gap-2">
                {group.usedBy.map((p) => (
                  <Link key={p.id} href={`/admin/${slug}/catalog/products/${p.id}`} className="rounded-full border border-line bg-bg px-3 py-1 text-sm font-semibold transition hover:border-accent hover:text-accent">
                    {loc(p.name, 'fr')}
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            {group ? (
              <Button variant="ghost" onClick={remove} disabled={pending} className="text-danger hover:bg-danger-soft">
                <Trash2 className="size-4" aria-hidden />
                Supprimer le groupe
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              {!group && <Button variant="secondary" onClick={onDone}>Annuler</Button>}
              <Button onClick={save} loading={pending}>{group ? 'Enregistrer le groupe' : 'Créer le groupe'}</Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function Num({ label, value, onChange, min, disabled }: { label: string; value: number; onChange: (v: number) => void; min: number; disabled?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">{label}</span>
      <Input type="number" inputMode="numeric" min={min} max={20} disabled={disabled} value={value} onChange={(e) => onChange(Math.min(20, Math.max(min, Math.floor(Number(e.target.value) || 0))))} className="h-10 w-24" />
    </label>
  );
}
