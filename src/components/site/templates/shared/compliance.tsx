'use client';

import { Info, MapPin } from 'lucide-react';
import { fmt } from '@/i18n/dictionaries';
import { loc } from '@/i18n/config';
import type { CatalogProduct } from '@/lib/catalog/types';
import { allergensKnown, productAllergens } from '@/lib/design/allergens';
import { cn } from '@/lib/utils';
import { useSite } from '../../site-context';
import { useDesign } from './use-design';

/** Texte du produit : « Contient : Gluten, Lait » (null si aucun allergène déclaré). */
export function allergenText(product: Pick<CatalogProduct, 'allergens'>, names: Record<string, string>, label: string): string | null {
  const list = productAllergens(product);
  if (list.length === 0) return null;
  return fmt(label, { list: list.map((a) => names[a] ?? a).join(', ') });
}

/** Une ligne discrète sur les cartes : les allergènes déclarés par le snack. */
export function AllergenLine({ product, className }: { product: CatalogProduct; className?: string }) {
  const { dict } = useSite();
  const d = useDesign();
  const text = allergenText(product, dict.allergens, d.allergens.containsLabel);
  if (!text) return null;
  return (
    <p className={cn('flex min-w-0 items-center gap-1 text-xs leading-snug text-muted', className)} title={text}>
      <Info className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{text}</span>
    </p>
  );
}

/** Pastilles d'allergènes (fiche produit) : nom complet, jamais d'abréviation seule. */
export function AllergenChips({ product, className }: { product: CatalogProduct; className?: string }) {
  const { dict } = useSite();
  const d = useDesign();
  const list = productAllergens(product);
  const known = allergensKnown(product);
  return (
    <div className={className}>
      <p className="text-xs font-bold uppercase tracking-wide text-muted">{known ? d.allergens.contains : d.allergens.title}</p>
      {!known ? (
        <p className="mt-1 text-sm font-semibold text-warn">{d.allergens.unknown}</p>
      ) : list.length === 0 ? (
        <p className="mt-1 text-sm text-muted">{d.allergens.noneDeclared}</p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {list.map((a) => (
            <li key={a} className="inline-flex items-center rounded-full border border-warn/35 bg-warn-soft px-2.5 py-1 text-xs font-bold text-warn">
              {dict.allergens[a] ?? a}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs leading-snug text-muted">{d.allergens.warning}</p>
    </div>
  );
}

/** Origine de la viande, quand le snack l'a renseignée (champ `origin` du catalogue). Ne s'affiche jamais sinon. */
export function OriginBadge({ origin, className }: { origin: CatalogProduct['origin'] | undefined; className?: string }) {
  const { locale } = useSite();
  const text = origin ? loc(origin, locale) : '';
  if (!text) return null;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full bg-ink/[0.06] px-2 py-0.5 text-[11px] font-semibold text-ink/80', className)} title={text}>
      <MapPin className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{text}</span>
    </span>
  );
}
