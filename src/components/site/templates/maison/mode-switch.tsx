'use client';

import { Bike, ShoppingBag, Utensils } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSite, type OrderMode } from '../../site-context';
import { useDesign } from '../shared/use-design';

// Sur un petit téléphone les trois choix se partagent la largeur, sans les icônes : rien ne doit dépasser de l'écran.
const CHOICE = 'inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[14px] transition active:scale-[0.98] sm:flex-none sm:gap-2 sm:px-5';
const ICON = 'hidden size-4 shrink-0 min-[400px]:block';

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
    <div role="radiogroup" aria-label={d.identity.modeLabel} className="flex w-full items-center gap-0.5 rounded-full border border-ink/15 bg-surface p-1 sm:inline-flex sm:w-auto">
      {items.map(({ key, label, Icon }) => {
        const on = hydrated && mode === key;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setMode(key)}
            className={cn(CHOICE, 'font-bold', on ? 'bg-ink text-bg' : 'text-ink/75 hover:text-ink')}
          >
            <Icon className={ICON} aria-hidden />
            {label}
          </button>
        );
      })}
      {delivery && (
        <button type="button" onClick={openChooser} className={cn(CHOICE, 'font-semibold text-ink/75 hover:text-ink')}>
          <Bike className={ICON} aria-hidden />
          {dict.mode.delivery}
        </button>
      )}
    </div>
  );
}
