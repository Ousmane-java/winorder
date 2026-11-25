'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import type { AdminGroup, AdminLink } from '@/lib/data/admin-catalog';
import { loc } from '@/i18n/config';
import { cn, formatPrice } from '@/lib/utils';
import { Input, Switch } from '@/components/ui/field';

/** Règle réellement appliquée à un choix : le réglage du produit, sinon celui du groupe. */
export function effectiveRule(link: AdminLink, group: AdminGroup) {
  return { min: link.min ?? group.min, max: link.max ?? group.max, free: link.free ?? group.freeCount, repeat: link.repeat ?? group.allowRepeat };
}

/** Résumé court d'une règle, pour les tableaux : « Obligatoire 2 · 2 inclus · max 4 · même choix possible ». */
export function ruleSummary(eff: ReturnType<typeof effectiveRule>): string {
  const parts = [eff.min > 0 ? `Obligatoire ${eff.min}` : 'Facultatif'];
  if (eff.free > 0) parts.push(`${eff.free} inclus`);
  if (eff.max > Math.max(eff.min, eff.free)) parts.push(`max ${eff.max}`);
  if (eff.repeat && eff.max > 1) parts.push('répétition');
  return parts.join(' · ');
}

export function NumberField({ label, value, onChange, min, max = 20 }: { label: string; value: number; onChange: (v: number) => void; min: number; max?: number }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">{label}</span>
      <Input type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(e) => onChange(Math.min(max, Math.max(min, Math.floor(Number(e.target.value) || 0))))} className="h-10 w-24" />
    </label>
  );
}

/**
 * Un choix de la commande (ex. « Sauces ») pour CE produit, en mots simples :
 * obligatoire ou non, combien sont inclus dans le prix, jusqu'à combien le client peut en prendre (les suivants au prix de l'option)
 * et s'il peut reprendre la même option. Sans réglage propre, c'est la règle du groupe qui s'applique.
 */
export function ChoiceRule({
  link,
  group,
  first,
  last,
  categoryName,
  pricesHref,
  onChange,
  onMove,
  onRemove,
  onApplyToCategory,
}: {
  link: AdminLink;
  group: AdminGroup;
  first: boolean;
  last: boolean;
  categoryName: string | null;
  pricesHref: string;
  onChange: (change: Partial<AdminLink>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onApplyToCategory: (() => Promise<void>) | null;
}) {
  const [applying, setApplying] = useState(false);
  const custom = link.min !== null || link.max !== null || link.free !== null || link.repeat !== null;
  const eff = { min: link.min ?? group.min, max: link.max ?? group.max, free: link.free ?? group.freeCount, repeat: link.repeat ?? group.allowRepeat };
  const required = eff.min > 0;

  /** Applique un changement en gardant des règles cohérentes (minimum ≤ maximum, inclus ≤ maximum). */
  const set = (change: Partial<typeof eff>) => {
    const next = { ...eff, ...change };
    const max = Math.max(next.max, next.min, 1);
    onChange({ min: next.min, max, free: Math.min(next.free, max), repeat: next.repeat });
  };

  const prices = group.options.filter((o) => o.isAvailable).map((o) => o.priceCents);
  const lo = prices.length ? Math.min(...prices) : 0;
  const hi = prices.length ? Math.max(...prices) : 0;
  const priceText = lo === hi ? formatPrice(lo, 'fr') : `de ${formatPrice(lo, 'fr')} à ${formatPrice(hi, 'fr')}`;

  const lines = [
    required ? `Le client doit en choisir ${eff.min === eff.max ? eff.min : `au moins ${eff.min}`}.` : 'Le client peut passer ce choix.',
    eff.free > 0 ? `${eff.free} ${eff.free > 1 ? 'sont inclus' : 'est inclus'} dans le prix.` : 'Chaque choix est facturé au prix de l’option.',
    eff.max > Math.max(eff.free, eff.min)
      ? `Il peut en prendre jusqu’à ${eff.max} : chaque choix en plus coûte le prix de l’option (${priceText}).`
      : eff.max > 1
        ? `Maximum ${eff.max}.`
        : '',
    eff.repeat && eff.max > 1 ? 'La même option peut être prise plusieurs fois.' : '',
  ].filter(Boolean);

  return (
    <li className="rounded-card border border-line bg-bg p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-bold">{loc(group.name, 'fr')}</p>
          <p className="text-sm text-muted">
            <span className={cn('font-bold', required ? 'text-ok' : 'text-muted')}>{required ? 'Obligatoire' : 'Facultatif'}</span>
            {' · '}
            {custom ? <span className="font-bold text-warn">réglage de ce produit</span> : 'réglage du groupe'}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <Switch label="Seulement en menu" checked={link.menuOnly} onChange={(c) => onChange({ menuOnly: c })} />
          Menu seulement
        </label>
        <div className="flex items-center">
          <button type="button" aria-label="Monter" disabled={first} onClick={() => onMove(-1)} className="grid size-9 place-items-center rounded-full text-muted hover:bg-ink/[0.06] disabled:opacity-30"><ArrowUp className="size-4" aria-hidden /></button>
          <button type="button" aria-label="Descendre" disabled={last} onClick={() => onMove(1)} className="grid size-9 place-items-center rounded-full text-muted hover:bg-ink/[0.06] disabled:opacity-30"><ArrowDown className="size-4" aria-hidden /></button>
          <button type="button" aria-label="Retirer ce choix" onClick={onRemove} className="grid size-9 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger"><Trash2 className="size-4" aria-hidden /></button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-4 border-t border-line pt-3">
        <div>
          <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">Le client doit…</span>
          <div role="radiogroup" aria-label="Obligatoire ou facultatif" className="inline-flex rounded-full border border-line bg-surface p-1">
            {[
              { value: true, text: 'Choisir (obligatoire)' },
              { value: false, text: 'Peut passer (facultatif)' },
            ].map((o) => (
              <button
                key={String(o.value)}
                type="button"
                role="radio"
                aria-checked={required === o.value}
                onClick={() => (o.value ? set({ min: Math.max(1, Math.min(eff.max, eff.free || 1)), free: eff.free || 1 }) : set({ min: 0 }))}
                className={cn('rounded-full px-3.5 py-1.5 text-sm font-bold transition', required === o.value ? 'bg-accent text-accent-fg shadow-sm' : 'text-muted hover:text-ink')}
              >
                {o.text}
              </button>
            ))}
          </div>
        </div>
        {required && <NumberField label="Nombre à choisir" value={eff.min} min={1} onChange={(n) => set({ min: n, free: eff.free === eff.min ? n : eff.free })} />}
        <NumberField label="Inclus dans le prix" value={eff.free} min={0} onChange={(n) => set({ free: n })} />
        <NumberField label="Maximum possible" value={eff.max} min={1} onChange={(n) => set({ max: n })} />
        <label className="flex items-center gap-2.5 pb-2 text-sm font-semibold">
          <Switch label="Même choix plusieurs fois" checked={eff.repeat} onChange={(c) => set({ repeat: c })} />
          Même choix plusieurs fois
        </label>
      </div>

      <div className="mt-3 rounded-[12px] border border-dashed border-line bg-surface px-3.5 py-3">
        <p className="mb-1 text-xs font-bold uppercase tracking-wide text-muted">Ce que verra le client</p>
        <p className="text-sm leading-relaxed">{lines.join(' ')}</p>
        <Link href={pricesHref} className="mt-1.5 inline-block text-sm font-bold text-accent underline-offset-4 hover:underline">
          Régler le prix des options (groupe « {loc(group.name, 'fr')} »)
        </Link>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {onApplyToCategory && (
          <button
            type="button"
            disabled={applying}
            onClick={async () => {
              setApplying(true);
              await onApplyToCategory();
              setApplying(false);
            }}
            className="rounded-full border border-line px-3.5 py-2 text-sm font-bold transition hover:border-accent hover:text-accent disabled:opacity-50"
          >
            {applying ? 'Application…' : `Appliquer à toute la catégorie${categoryName ? ` « ${categoryName} »` : ''}`}
          </button>
        )}
        {custom && (
          <button type="button" onClick={() => onChange({ min: null, max: null, free: null, repeat: null })} className="rounded-full px-3.5 py-2 text-sm font-bold text-accent hover:bg-accent-soft">
            Revenir au réglage du groupe
          </button>
        )}
      </div>
    </li>
  );
}
