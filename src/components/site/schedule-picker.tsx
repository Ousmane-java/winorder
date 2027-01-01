'use client';

import { useCallback, useEffect, useState, useRef } from 'react';
import { CalendarClock, Zap } from 'lucide-react';
import { loadSlots } from '@/app/actions/orders';
import type { Slot } from '@/lib/schedule';
import { fmt } from '@/i18n/dictionaries';
import { formatClock, formatDay } from '@/lib/service';
import { cn } from '@/lib/utils';
import { useSite } from './site-context';

export type When = 'asap' | 'later';

/**
 * « Quand veux-tu récupérer ta commande ? » : dès que possible, ou un créneau aujourd'hui.
 * Les créneaux viennent du serveur (horaires, délai minimum, capacité) ; un créneau complet est grisé.
 * Le serveur les revérifie de toute façon au moment de la commande.
 */
export function SchedulePicker({
  when,
  onWhen,
  slot,
  onSlot,
  asapHint,
  reloadKey,
  invalid,
  preorder = false,
  dineIn,
}: {
  when: When;
  onWhen: (w: When) => void;
  slot: string | null;
  onSlot: (iso: string | null) => void;
  /** ex. « Retrait estimé vers 12h20 » */
  asapHint: string | null;
  /** change quand le serveur a refusé un créneau : on recharge la liste */
  reloadKey: number;
  invalid: boolean;
  /** snack fermé : on choisit directement une heure du prochain jour d'ouverture */
  preorder?: boolean;
  /** sur place : on parle d'arrivée, pas de retrait */
  dineIn: boolean;
}) {
  const { dict, locale, tenant } = useSite();
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');

  // le rafraîchissement périodique doit voir l'heure choisie MAINTENANT, pas celle du moment où il a démarré
  const chosen = useRef(slot);
  useEffect(() => {
    chosen.current = slot;
  }, [slot]);

  const load = useCallback(async () => {
    setState((s) => (s === 'idle' ? 'loading' : s));
    try {
      const res = await loadSlots(tenant.slug);
      if (!res.ok) {
        setState('error');
        return;
      }
      setSlots(res.slots);
      setState('idle');
      // le créneau choisi n'existe plus ou vient d'être complété : on le retire
      const current = chosen.current;
      onSlot(current && res.slots.some((s) => s.start === current && !s.full) ? current : null);
    } catch {
      setState('error');
    }
  }, [tenant.slug, onSlot]);

  const later = preorder || when === 'later';
  const dayTitle = slots?.length ? fmt(dict.checkout.slotPick, { day: formatDay(new Date(slots[0]!.start), tenant.timezone, locale) }) : '';

  useEffect(() => {
    if (!later) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement des créneaux à l'ouverture du choix et à chaque refus du serveur
    void load();
    const timer = setInterval(() => void load(), 45_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on ne relance que sur l'ouverture et le rechargement demandé
  }, [later, preorder, reloadKey, tenant.slug]);

  return (
    <section className="rounded-card border border-line bg-surface p-5 md:p-6" aria-labelledby="c-when">
      <h2 id="c-when" className="heading text-xl">{dineIn ? dict.checkout.whenTitleDineIn : dict.checkout.whenTitle}</h2>
      {!preorder && (
        <div className="mt-3 grid gap-2.5 min-[480px]:grid-cols-2" role="radiogroup" aria-labelledby="c-when">
          <Choice active={when === 'asap'} onClick={() => onWhen('asap')} icon={<Zap className="size-5" aria-hidden />} title={dict.checkout.whenAsap} hint={asapHint} />
          <Choice active={when === 'later'} onClick={() => onWhen('later')} icon={<CalendarClock className="size-5" aria-hidden />} title={dict.checkout.whenLater} hint={null} />
        </div>
      )}

      {later && (
        <div className="anim-fade mt-4" aria-live="polite">
          {state === 'error' && <p role="alert" className="text-sm font-semibold text-danger">{dict.checkout.slotsError}</p>}
          {slots === null && state !== 'error' && <p className="text-sm text-muted">{dict.checkout.slotsLoading}</p>}
          {slots !== null && slots.length === 0 && <p className="text-sm font-semibold text-muted">{preorder ? dict.checkout.preorderNone : dict.checkout.slotsNone}</p>}
          {slots !== null && slots.length > 0 && (
            <>
              <p className="mb-2 text-sm font-bold">{dayTitle}</p>
              <div
                role="radiogroup"
                aria-label={dayTitle}
                aria-invalid={invalid}
                className={cn('grid max-h-64 grid-cols-3 gap-2 overflow-y-auto p-1 sm:grid-cols-4', invalid && 'rounded-card ring-4 ring-danger/15')}
              >
                {slots.map((s) => {
                  const active = slot === s.start;
                  return (
                    <button
                      key={s.start}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={s.full}
                      onClick={() => onSlot(s.start)}
                      className={cn(
                        'flex min-h-14 flex-col items-center justify-center rounded-[12px] border-2 px-2 py-2 text-center transition',
                        s.full && 'cursor-not-allowed border-line bg-ink/[0.04] text-muted line-through decoration-muted/60',
                        !s.full && (active ? 'border-accent bg-accent text-accent-fg shadow-sm' : 'border-line bg-bg hover:border-ink/30'),
                      )}
                    >
                      <span className="text-[16px] font-extrabold tabular-nums">{formatClock(new Date(s.start), tenant.timezone, locale)}</span>
                      {s.full && <span className="text-[11px] font-bold uppercase no-underline">{dict.checkout.slotFull}</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Choice({ active, onClick, icon, title, hint }: { active: boolean; onClick: () => void; icon: React.ReactNode; title: string; hint: string | null }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        'flex min-h-[4.5rem] flex-col items-start justify-center gap-1 rounded-card border-2 p-3.5 text-left transition min-[480px]:min-h-[5.5rem] min-[480px]:justify-between',
        active ? 'border-accent bg-accent-soft' : 'border-line bg-bg hover:border-ink/30',
      )}
    >
      <span className={cn('flex items-center gap-2 text-[15px] font-bold', active && 'text-accent-ink')}>
        {icon}
        {title}
      </span>
      {hint && <span className="text-[13px] leading-snug text-muted">{hint}</span>}
    </button>
  );
}
