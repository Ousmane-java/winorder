'use client';

import { Bike, ShoppingBag, Utensils } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSite, type OrderMode } from '../../site-context';
import { useDesign } from '../shared/use-design';

/** Sur place / à emporter en un toucher (la livraison, chez les plateformes du snack, ouvre le choix complet). */
export function ModeSwitch() {
  const { tenant, dict, mode, setMode, openChooser, hydrated } = useSite();
  const d = useDesign();
  const items = [
    tenant.acceptDineIn && { key: 'dine_in' as const, label: dict.mode.dineIn, Icon: Utensils },
    tenant.acceptTakeaway && { key: 'takeaway' as const, label: dict.mode.takeaway, Icon: ShoppingBag },
  ].filter(Boolean) as { key: OrderMode; label: string; Icon: typeof Bike }[];
  const delivery = tenant.deliveryLinks.length > 0;
  if (items.length === 0 && !delivery) return null;

  return (
    <div role="radiogroup" aria-label={d.identity.modeLabel} className="inline-flex max-w-full items-center gap-0.5 rounded-full border border-ink/15 bg-surface p-1">
      {items.map(({ key, label, Icon }) => {
        const on = hydrated && mode === key;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setMode(key)}
            className={cn('inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[14px] font-bold sm:gap-2 sm:px-5 transition active:scale-[0.98]', on ? 'bg-ink text-bg' : 'text-ink/75 hover:text-ink')}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {label}
          </button>
        );
      })}
      {delivery && (
        <button type="button" onClick={openChooser} className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[14px] font-semibold sm:gap-2 sm:px-5 text-ink/75 transition hover:text-ink active:scale-[0.98]">
          <Bike className="size-4 shrink-0" aria-hidden />
          {dict.mode.delivery}
        </button>
      )}
    </div>
  );
}
