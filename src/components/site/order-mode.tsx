'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowLeft, ArrowRight, ArrowUpRight, Bike, CirclePause, DoorClosed, Phone, ShoppingBag, Utensils } from 'lucide-react';
import { fmt } from '@/i18n/dictionaries';
import { loc } from '@/i18n/config';
import { platformName } from '@/lib/data/delivery';
import type { ServiceInfo } from '@/lib/data/service-info';
import { formatTimeString, formatWhen, formatYmd } from '@/lib/service';
import { haptic } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { buttonClasses } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { useSite, type OrderMode } from './site-context';

/** Le texte qui explique pourquoi on ne peut pas commander (raison écrite par le snack, ou texte par défaut). */
function useBlockedText() {
  const { dict, locale, service } = useSite();
  if (!service || service.state === 'open' || service.preorder) return null;
  const paused = service.state === 'paused';
  const title = paused ? dict.blocked.pausedTitle : dict.blocked.closedTitle;
  let detail: string;
  if (paused) {
    detail = service.reason === 'platform' ? dict.blocked.platformPaused : service.message ? loc(service.message, locale) : dict.blocked.pausedDefault;
  } else {
    detail = nextOpening(service, dict, locale) ?? dict.status.closedHint;
  }
  const reason = !paused && service.closure?.reason ? loc(service.closure.reason, locale) : null;
  return { paused, title, detail: reason ? `${reason} · ${detail}` : detail };
}

function nextOpening(service: ServiceInfo, dict: ReturnType<typeof useSite>['dict'], locale: 'fr' | 'en'): string | null {
  if (service.closure) return fmt(dict.status.reopens, { date: formatYmd(service.closure.until, locale, 1) });
  if (!service.next) return null;
  const day = service.next.dayOffset === 0 ? dict.status.today : service.next.dayOffset === 1 ? dict.status.tomorrow : dict.days[service.next.day];
  return fmt(dict.status.opensAt, { day, time: formatTimeString(service.next.time, locale) });
}

/** Bandeau tout en haut du site : pause ou fermeture annoncée dès l'arrivée, avec la raison. */
export function OrderingNotice() {
  const blocked = useBlockedText();
  const pathname = usePathname();
  const { dict, locale, service, tenant } = useSite();
  // sur le suivi d'une commande déjà passée, ce bandeau n'a pas lieu d'être
  if (pathname.includes('/order/')) return null;
  if (service?.preorder) {
    return (
      <div role="status" className="border-b border-accent/30 bg-accent-soft px-4 py-2.5 text-center text-sm font-semibold text-accent-ink">
        <span className="block font-extrabold sm:inline">{dict.blocked.closedTitle}</span>
        <span className="block font-medium sm:ml-2 sm:inline">{fmt(dict.blocked.preorder, { when: formatWhen(new Date(service.preorder.firstSlot), tenant.timezone, locale) })}</span>
      </div>
    );
  }
  if (!blocked) return null;
  return (
    <div role="status" className={cn('border-b px-4 py-2.5 text-center text-sm font-semibold', blocked.paused ? 'border-warn/30 bg-warn-soft text-warn' : 'border-line bg-ink/[0.06] text-ink')}>
      <span className="block font-extrabold sm:inline">{blocked.title}</span>
      <span className="block font-medium sm:ml-2 sm:inline">{blocked.detail}</span>
    </div>
  );
}

/** Ouverte dès qu'un client essaie de commander alors que ce n'est pas possible : on le dit, rien n'est ajouté au panier. */
export function OrderingBlockedSheet() {
  const { blockedOpen, closeBlocked, dict, tenant } = useSite();
  const blocked = useBlockedText();
  return (
    <Sheet open={blockedOpen && blocked !== null} onClose={closeBlocked} label={blocked?.title ?? ''} closeLabel={dict.product.close}>
      {blocked && (
        <div className="px-5 pb-7 pt-8 pr-16 text-center md:px-8 md:pb-9">
          <span className={cn('anim-check mx-auto grid size-16 place-items-center rounded-full', blocked.paused ? 'bg-warn-soft text-warn' : 'bg-ink/[0.07] text-ink')}>
            {blocked.paused ? <CirclePause className="size-8" aria-hidden /> : <DoorClosed className="size-8" aria-hidden />}
          </span>
          <h2 className="heading mt-5 text-3xl leading-none">{blocked.title}</h2>
          <p className="mx-auto mt-3 max-w-sm text-[16px] leading-snug text-ink/85">{blocked.detail}</p>
          <p className="mx-auto mt-3 max-w-sm text-sm text-muted">{dict.blocked.whyNot}</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button type="button" onClick={closeBlocked} className={buttonClasses('primary', 'lg')}>
              {dict.blocked.browse}
            </button>
            {tenant.phone && (
              <a href={`tel:${tenant.phone.replace(/[^\d+]/g, '')}`} className={buttonClasses('secondary', 'lg')}>
                <Phone className="size-4" aria-hidden />
                {fmt(dict.blocked.call, { name: tenant.name })}
              </a>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** Le choix qui s'ouvre au début d'une commande : sur place, à emporter ou livraison. */
export function OrderModeSheet() {
  const { chooserOpen, closeChooser, dict } = useSite();
  return (
    <Sheet open={chooserOpen} onClose={closeChooser} label={dict.mode.title} closeLabel={dict.product.close}>
      <Chooser />
    </Sheet>
  );
}

function Chooser() {
  const { tenant, dict, mode, chooseMode } = useSite();
  const [step, setStep] = useState<'modes' | 'delivery'>('modes');
  const platforms = tenant.deliveryLinks.map(platformName);

  const pick = (m: OrderMode) => {
    haptic(12);
    chooseMode(m);
  };

  const options = [
    tenant.acceptDineIn && { key: 'dine_in' as const, icon: Utensils, title: dict.mode.dineIn, hint: dict.mode.dineInHint },
    tenant.acceptTakeaway && { key: 'takeaway' as const, icon: ShoppingBag, title: dict.mode.takeaway, hint: dict.mode.takeawayHint },
    tenant.deliveryLinks.length > 0 && { key: 'delivery' as const, icon: Bike, title: dict.mode.delivery, hint: fmt(dict.mode.deliveryHint, { platforms: platforms.join(' · ') }) },
  ].filter(Boolean) as { key: OrderMode | 'delivery'; icon: typeof Bike; title: string; hint: string }[];

  if (step === 'delivery') {
    return <DeliveryPlatforms onBack={() => setStep('modes')} />;
  }

  return (
    <div className="px-5 pb-7 pt-6 pr-16 md:px-8 md:pb-9">
      <h2 className="heading text-3xl leading-none md:text-4xl">{dict.mode.title}</h2>
      <p className="mt-2 text-[15px] text-muted">{dict.mode.subtitle}</p>
      <ul className="mt-6 space-y-3">
        {options.map(({ key, icon: Icon, title, hint }, i) => {
          const selected = key === mode;
          return (
            <li key={key} className="anim-rise" style={{ animationDelay: `${i * 70}ms` }}>
              <button
                type="button"
                onClick={() => (key === 'delivery' ? setStep('delivery') : pick(key))}
                className={cn(
                  'group flex w-full items-center gap-4 rounded-card border-2 p-4 text-left transition active:scale-[0.99]',
                  selected ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-accent',
                )}
              >
                <span className={cn('grid size-14 shrink-0 place-items-center rounded-full transition', selected ? 'bg-accent text-accent-fg' : 'bg-accent-soft text-accent-ink group-hover:bg-accent group-hover:text-accent-fg')}>
                  <Icon className="size-6" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[18px] font-bold leading-tight">{title}</span>
                  <span className="mt-0.5 block text-sm leading-snug text-muted">{hint}</span>
                </span>
                <ArrowRight className="size-5 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent-ink" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Les plateformes de livraison du snack : le client termine sa commande chez elles. */
export function DeliveryPlatforms({ onBack, embedded = false }: { onBack?: () => void; embedded?: boolean }) {
  const { tenant, dict } = useSite();
  return (
    <div className={embedded ? '' : 'px-5 pb-6 pt-6 pr-16 md:px-8 md:pb-8'}>
      {onBack && (
        <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-muted transition hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden />
          {dict.mode.back}
        </button>
      )}
      <h2 className={embedded ? 'heading text-xl' : 'heading text-3xl leading-none'}>{dict.mode.deliveryTitle}</h2>
      <p className="mt-2 text-[15px] text-muted">{dict.mode.deliveryIntro}</p>
      <ul className="mt-5 space-y-3">
        {tenant.deliveryLinks.map((link, i) => (
          <li key={`${link.platform}-${i}`} className="anim-rise" style={{ animationDelay: `${i * 70}ms` }}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between gap-4 rounded-card border-2 border-line bg-surface p-4 transition hover:border-accent active:scale-[0.99]"
            >
              <span className="flex items-center gap-3.5">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-ink">
                  <Bike className="size-5" aria-hidden />
                </span>
                <span className="text-[17px] font-bold">{platformName(link)}</span>
              </span>
              <ArrowUpRight className="size-5 text-muted transition group-hover:text-accent-ink" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-sm leading-snug text-muted">{dict.mode.deliveryNote}</p>
    </div>
  );
}
