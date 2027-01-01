'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, Banknote, Bike, CheckCircle2, Clock, CreditCard, Loader2, ShoppingBag, Tag, Utensils, X } from 'lucide-react';
import { placeOrder, type PlaceOrderResult } from '@/app/actions/orders';
import { checkPromoCode } from '@/app/actions/promo';
import { getDeviceId } from '@/lib/device';
import { rememberOrder, tableStore } from '@/lib/order-history';
import { computeDiscount, type PromoRule } from '@/lib/promo';
import { fmt } from '@/i18n/dictionaries';
import { loc } from '@/i18n/config';
import { summarizeLine } from '@/lib/catalog/summary';
import { formatClock, formatWhen } from '@/lib/service';
import { cn, formatPrice } from '@/lib/utils';
import { Button, buttonClasses } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { CartMessage } from './cart-message';
import { DeliveryPlatforms } from './order-mode';
import { SchedulePicker, type When } from './schedule-picker';
import { OptionStack, ProductThumb, lineOptions } from './line-art';
import { useSite } from './site-context';

type Mode = 'takeaway' | 'dine_in';
type Pay = 'counter' | 'online';

/** Prénom retenu sur l’appareil, séparément pour chaque restaurant. */
const nameKey = (slug: string) => `customer-name:${slug}`;

export function CheckoutForm() {
  const { dict, locale, tenant, lines, subtotalCents, hydrated, href, clearCart, removeLine, openProduct, invalidCount, catalog, mode: chosenMode, setMode: rememberMode, service } = useSite();
  const router = useRouter();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  // un seul champ à remplir (le prénom) ; le numéro ne s’ouvre que si le client le demande
  const [askPhone, setAskPhone] = useState(false);
  const [mode, setMode] = useState<Mode>(chosenMode ?? (tenant.acceptTakeaway ? 'takeaway' : 'dine_in'));
  // « Livraison » : la commande se termine chez la plateforme du snack, pas ici
  const [wantsDelivery, setWantsDelivery] = useState(false);
  const [pay, setPay] = useState<Pay>(tenant.payOnlineEnabled ? 'online' : 'counter');
  const [note, setNote] = useState('');
  // commander pour plus tard (créneau choisi) et numéro de table
  const [when, setWhen] = useState<When>('asap');
  const [slot, setSlot] = useState<string | null>(null);
  const [slotKey, setSlotKey] = useState(0);
  const [table, setTable] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // la commande est partie : le panier est vidé, mais on affiche « envoyée » (jamais « panier vide ») le temps d'arriver sur le suivi
  const [placed, setPlaced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [badLines, setBadLines] = useState<Set<number>>(new Set());
  // code promo : on garde la règle renvoyée par le serveur pour AFFICHER la remise ; le serveur la recalcule à la commande
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState<{ code: string; rule: PromoRule } | null>(null);
  const [promoMsg, setPromoMsg] = useState<string | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  // une référence par tentative : un double clic ou une coupure réseau ne crée jamais deux commandes
  const clientRef = useRef<string | null>(null);

  // Next.js garde cette page en mémoire quand on la quitte (retour à la carte après une commande, par exemple).
  // On la remet à zéro à ce moment-là : sinon la commande suivante repartirait avec l'ancien état « envoi en cours ».
  useLayoutEffect(
    () => () => {
      setSubmitting(false);
      setPlaced(false);
      setError(null);
      setBadLines(new Set());
    },
    [],
  );

  useEffect(() => {
    // le mode choisi sur la page d'accueil est lu après le montage (stockage local) : on l'applique dès qu'il est connu
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronisation avec le choix mémorisé
    if (chosenMode) setMode(chosenMode);
  }, [chosenMode]);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- on retrouve le prénom d'une commande précédente
      setName(window.localStorage.getItem(nameKey(tenant.slug)) ?? '');
    } catch {
      /* ignoré */
    }
  }, [tenant.slug]);

  useEffect(() => {
    // numéro de table venu d'un QR code (?table=12) ou saisi lors d'une commande précédente
    const saved = tableStore.get(tenant.slug);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- prérempli une seule fois depuis le stockage local
    if (saved) setTable(saved);
  }, [tenant.slug]);

  if (!hydrated) {
    return <div className="mx-auto max-w-5xl animate-pulse px-4 py-12"><div className="h-64 rounded-card bg-ink/[0.07]" /></div>;
  }

  if (placed) {
    return (
      <div className="mx-auto grid max-w-md place-items-center gap-4 px-4 py-24 text-center" role="status" aria-live="polite">
        <span className="grid size-16 place-items-center rounded-full bg-ok-soft text-ok">
          <CheckCircle2 className="size-8" aria-hidden />
        </span>
        <h1 className="heading text-3xl">{dict.checkout.placedTitle}</h1>
        <p className="flex items-center gap-2 text-muted">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {dict.checkout.placedHint}
        </p>
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="mx-auto grid max-w-md place-items-center gap-4 px-4 py-24 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-accent-soft text-accent-ink">
          <ShoppingBag className="size-7" aria-hidden />
        </span>
        <h1 className="heading text-3xl">{dict.cart.empty}</h1>
        <p className="text-muted">{dict.cart.emptyHint}</p>
        <Link href={href('#menu')} className={buttonClasses('primary', 'lg')}>
          {dict.checkout.back}
        </Link>
      </div>
    );
  }

  const nameInvalid = touched && name.trim().length === 0;
  const belowMin = tenant.minOrderCents > 0 && subtotalCents < tenant.minOrderCents;
  const discount = promo ? computeDiscount(promo.rule, subtotalCents) : 0;
  const activePromo = promo && discount > 0 ? promo : null;
  const payableCents = subtotalCents - discount;

  const applyPromo = async () => {
    if (!promoInput.trim() || promoBusy) return;
    setPromoBusy(true);
    setPromoMsg(null);
    try {
      const r = await checkPromoCode({ slug: tenant.slug, code: promoInput, subtotalCents });
      if (r.ok) {
        setPromo({ code: r.code, rule: r.rule });
        setPromoInput('');
      } else if (r.reason === 'min_order') {
        setPromoMsg(fmt(dict.checkout.promoMin, { price: formatPrice(r.minOrderCents ?? 0, locale) }));
      } else {
        setPromoMsg(r.reason === 'too_many' ? dict.checkout.promoTooMany : dict.checkout.promoInvalid);
      }
    } catch {
      setPromoMsg(dict.checkout.generic);
    }
    setPromoBusy(false);
  };
  const state = service?.state;
  // snack fermé mais commande à l'avance possible : un créneau obligatoire, et en ligne seulement sauf autorisation du snack
  const preorder = state === 'closed' && Boolean(service?.preorder);
  const counterOk = tenant.payCounterEnabled && (!preorder || tenant.preorderCounterAllowed);
  const method: Pay = pay === 'counter' && !counterOk ? 'online' : pay === 'online' && !tenant.payOnlineEnabled ? 'counter' : pay;
  const picksSlot = preorder || (tenant.scheduleEnabled && when === 'later');
  const blockedMessage =
    state === 'closed' && !preorder
      ? dict.checkout.closed
      : state === 'paused'
        ? service?.reason === 'platform'
          ? dict.blocked.platformPaused
          : service?.message
            ? loc(service.message, locale)
            : dict.checkout.paused
        : null;

  const errorMessages: Record<string, string> = {
    invalid: dict.checkout.invalid,
    closed: dict.checkout.closed,
    paused: dict.checkout.paused,
    payment: dict.pay.unavailable,
    mode: dict.checkout.generic,
    not_found: dict.checkout.closed,
    rate_limited: dict.checkout.rateLimited,
    min_order: fmt(dict.checkout.minOrder, { price: formatPrice(tenant.minOrderCents, locale) }),
    promo: dict.checkout.promoGone,
    slot: dict.checkout.slotInvalid,
    slot_full: dict.checkout.slotFullError,
    table: dict.checkout.tableRequired,
  };

  const askTable = mode === 'dine_in' && tenant.tableMode !== 'off';
  const tableMissing = askTable && tenant.tableMode === 'required' && table.trim().length === 0;
  const slotMissing = picksSlot && !slot;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (wantsDelivery || name.trim().length === 0 || belowMin || blockedMessage || submitting || tableMissing || slotMissing) return;
    setSubmitting(true);
    setBadLines(new Set());
    clientRef.current ??= crypto.randomUUID();
    let result: PlaceOrderResult;
    try {
      result = await placeOrder({
        slug: tenant.slug,
        locale,
        clientRef: clientRef.current,
        deviceId: getDeviceId(),
        customerName: name.trim(),
        customerPhone: phone.trim(),
        diningMode: mode,
        paymentMethod: method,
        note: note.trim(),
        promoCode: activePromo?.code,
        scheduledFor: picksSlot && slot ? slot : undefined,
        tableLabel: askTable && table.trim() ? table.trim() : undefined,
        lines: lines.map((l) => l.config),
      });
    } catch {
      result = { ok: false, error: 'generic' };
    }
    if (result.ok) {
      try {
        window.localStorage.setItem(nameKey(tenant.slug), name.trim());
      } catch {
        /* ignoré */
      }
      // historique local pour « Recommander » (prénom, date et choix du panier : rien d'autre)
      rememberOrder(tenant.slug, { token: result.token, name: name.trim(), at: new Date().toISOString(), lines: lines.map((l) => l.config) });
      if (askTable && table.trim()) tableStore.update(tenant.slug, () => table.trim());
      // cette commande est terminée : la suivante aura sa propre référence (sinon le serveur renverrait l'ancienne commande)
      clientRef.current = null;
      setPromo(null);
      setPromoInput('');
      setPromoMsg(null);
      setNote('');
      setPlaced(true);
      clearCart();
      router.push(href(`/order/${result.token}`));
      return;
    }
    setSubmitting(false);
    // un panier qui a changé = une nouvelle tentative ; une erreur réseau = on garde la même référence
    if (result.error !== 'generic') clientRef.current = null;
    if (result.error === 'invalid' && result.badLines) setBadLines(new Set(result.badLines));
    if (result.error === 'promo') setPromo(null);
    // créneau refusé (complet entre-temps, ou plus valable) : on recharge la liste et le client en choisit un autre
    if (result.error === 'slot' || result.error === 'slot_full') {
      setSlot(null);
      setSlotKey((k) => k + 1);
    }
    setError(errorMessages[result.error] ?? dict.checkout.generic);
  };

  const clock = (iso: string) => formatClock(new Date(iso), tenant.timezone, locale);
  const dineIn = mode === 'dine_in';
  const asapEstimate =
    service && state === 'open'
      ? service.showRange
        ? fmt(dineIn ? dict.checkout.pickupRangeDineIn : dict.checkout.pickupRange, { from: clock(service.readyFrom), to: clock(service.readyTo) })
        : fmt(dineIn ? dict.checkout.pickupEstimateDineIn : dict.checkout.pickupEstimate, { time: clock(service.readyAt) })
      : null;
  const estimate =
    picksSlot && slot
      ? fmt(dineIn ? dict.checkout.scheduledEstimateDineIn : dict.checkout.scheduledEstimate, { time: formatWhen(new Date(slot), tenant.timezone, locale) })
      : service && state === 'open'
        ? method === 'counter'
          ? fmt(dict.checkout.afterPayment, { min: service.minutes })
          : asapEstimate
        : null;

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-5xl px-4 pb-10 pt-6 md:px-6 md:pt-10">
      <Link href={href('#menu')} className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        {dict.checkout.back}
      </Link>
      <h1 className="heading mb-8 text-4xl md:text-5xl">{dict.checkout.title}</h1>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px] lg:items-start">
        <div className="space-y-6">
          <section className="space-y-4 rounded-card border border-line bg-surface p-5 md:p-6">
            <Field label={dict.checkout.name} hint={dict.checkout.nameHint} error={nameInvalid ? dict.checkout.nameRequired : null} htmlFor="c-name">
              <Input
                id="c-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={dict.checkout.namePlaceholder}
                autoComplete="given-name"
                maxLength={60}
                aria-invalid={nameInvalid}
                className={cn('h-12 text-base', nameInvalid && 'border-danger')}
              />
            </Field>
            {askPhone ? (
              <Field label={dict.checkout.phone} hint={dict.checkout.phoneHint} htmlFor="c-phone">
                <Input
                  id="c-phone"
                  type="tel"
                  autoFocus
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="tel"
                  maxLength={30}
                  className="h-12 text-base"
                />
              </Field>
            ) : (
              <button type="button" onClick={() => setAskPhone(true)} className="text-sm font-bold text-accent underline-offset-4 hover:underline">
                + {dict.checkout.addPhone}
              </button>
            )}
          </section>

          <section className="rounded-card border border-line bg-surface p-5 md:p-6" aria-labelledby="c-mode">
            <h2 id="c-mode" className="heading text-xl">{dict.checkout.mode}</h2>
            <div className={cn('mt-3 grid gap-2.5 sm:gap-3', tenant.deliveryLinks.length > 0 ? 'grid-cols-3' : 'grid-cols-2')} role="radiogroup" aria-labelledby="c-mode">
              {tenant.acceptTakeaway && (
                <ModeTile active={!wantsDelivery && mode === 'takeaway'} onClick={() => (setWantsDelivery(false), setMode('takeaway'), rememberMode('takeaway'))} icon={<ShoppingBag className="size-7 sm:size-8" strokeWidth={1.75} />} title={dict.checkout.takeaway} />
              )}
              {tenant.acceptDineIn && (
                <ModeTile active={!wantsDelivery && mode === 'dine_in'} onClick={() => (setWantsDelivery(false), setMode('dine_in'), rememberMode('dine_in'))} icon={<Utensils className="size-7 sm:size-8" strokeWidth={1.75} />} title={dict.checkout.dineIn} />
              )}
              {tenant.deliveryLinks.length > 0 && (
                <ModeTile active={wantsDelivery} onClick={() => setWantsDelivery(true)} icon={<Bike className="size-7 sm:size-8" strokeWidth={1.75} />} title={dict.checkout.deliveryTitle} />
              )}
            </div>
          </section>

          {wantsDelivery && (
            <section className="anim-fade rounded-card border-2 border-accent/40 bg-accent-soft/40 p-5 md:p-6" aria-live="polite">
              <DeliveryPlatforms embedded />
            </section>
          )}

          {!wantsDelivery && askTable && (
            <section className="rounded-card border border-line bg-surface p-5 md:p-6">
              <Field
                label={dict.checkout.tableTitle}
                hint={tenant.tableMode === 'required' ? dict.checkout.tableHintRequired : dict.checkout.tableHintOptional}
                error={touched && tableMissing ? dict.checkout.tableRequired : null}
                htmlFor="c-table"
              >
                <Input
                  id="c-table"
                  value={table}
                  onChange={(e) => setTable(e.target.value.replace(/[^A-Za-z0-9 -]/g, '').slice(0, 10))}
                  placeholder={dict.checkout.tablePlaceholder}
                  inputMode="text"
                  autoComplete="off"
                  maxLength={10}
                  aria-invalid={touched && tableMissing}
                  className={cn('h-12 w-40 text-base', touched && tableMissing && 'border-danger')}
                />
              </Field>
            </section>
          )}

          {!wantsDelivery && (preorder || tenant.scheduleEnabled) && (
            <SchedulePicker when={when} onWhen={setWhen} slot={slot} onSlot={setSlot} asapHint={asapEstimate} reloadKey={slotKey} invalid={touched && slotMissing} preorder={preorder} dineIn={dineIn} />
          )}

          {!wantsDelivery && (
          <>
          <section className="rounded-card border border-line bg-surface p-5 md:p-6" aria-labelledby="c-pay">
            <h2 id="c-pay" className="heading text-xl">{dict.checkout.payment}</h2>
            <div className="mt-3 grid gap-3" role="radiogroup" aria-labelledby="c-pay">
              {tenant.payOnlineEnabled && (
                <ChoiceCard
                  active={method === 'online'}
                  onClick={() => setPay('online')}
                  icon={<CreditCard className="size-5" />}
                  title={dict.checkout.payOnline}
                  hint={dict.checkout.payOnlineHint}
                />
              )}
              {counterOk && (
                <ChoiceCard
                  active={method === 'counter'}
                  onClick={() => setPay('counter')}
                  icon={<Banknote className="size-5" />}
                  title={dict.checkout.payCounter}
                  hint={dict.checkout.payCounterHint}
                />
              )}
            </div>
            {preorder && !counterOk && <p className="mt-3 text-sm text-muted">{dict.checkout.preorderPay}</p>}
          </section>

          <section className="rounded-card border border-line bg-surface p-5 md:p-6">
            <Field label={dict.checkout.note} htmlFor="c-note">
              <Textarea id="c-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} />
            </Field>
          </section>
          </>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="heading mb-3 text-xl">{dict.checkout.summary}</h2>
            <ul className="divide-y divide-line">
              {lines.map((line, index) => {
                const summary = summarizeLine(catalog, line.config, locale);
                const bad = badLines.has(index) || line.invalid;
                return (
                  <li key={line.id} className={cn('flex justify-between gap-3 py-3 text-[15px]', bad && '-mx-2 rounded-[10px] bg-danger-soft px-2')}>
                    <ProductThumb product={line.product} className="size-14 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold leading-snug">
                        {line.config.quantity}× {loc(line.product.name, locale)}
                        {line.config.isMenu && <span className="ml-1.5 text-xs font-bold uppercase text-accent-ink">{dict.cart.menu}</span>}
                      </p>
                      {summary.groups.length > 0 && (
                        <p className="mt-0.5 line-clamp-2 text-sm text-muted">{summary.groups.map((g) => g.value).join(' · ')}</p>
                      )}
                      <div className="mt-1.5"><OptionStack options={lineOptions(catalog, line.config)} size="size-6" locale={locale} max={8} /></div>
                      {bad && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                          {line.invalid && (
                            <button type="button" onClick={() => openProduct(line.product.id, line.id)} className="text-sm font-bold text-accent-ink underline underline-offset-4">
                              {dict.cart.edit}
                            </button>
                          )}
                          <button type="button" onClick={() => removeLine(line.id)} className="text-sm font-bold text-danger underline underline-offset-4">
                            {dict.cart.remove}
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="shrink-0 font-semibold tabular-nums">{formatPrice(line.priced.lineCents, locale)}</p>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 border-t border-line pt-4">
              {activePromo ? (
                <div className="mb-3 flex items-center justify-between gap-3 rounded-[10px] bg-ok-soft px-3 py-2.5 text-sm font-semibold text-ok">
                  <span className="flex items-center gap-2">
                    <Tag className="size-4 shrink-0" aria-hidden />
                    {fmt(dict.checkout.promoApplied, { code: activePromo.code })}
                  </span>
                  <button type="button" onClick={() => setPromo(null)} className="inline-flex items-center gap-1 font-bold underline-offset-2 hover:underline">
                    <X className="size-3.5" aria-hidden />
                    {dict.checkout.promoRemove}
                  </button>
                </div>
              ) : (
                <div className="mb-3">
                  <div className="flex gap-2">
                    <Input
                      aria-label={dict.checkout.promoTitle}
                      placeholder={dict.checkout.promoPlaceholder}
                      value={promoInput}
                      maxLength={40}
                      autoComplete="off"
                      onChange={(e) => setPromoInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void applyPromo();
                        }
                      }}
                      className="uppercase"
                    />
                    <Button type="button" variant="secondary" onClick={applyPromo} loading={promoBusy} disabled={!promoInput.trim()}>
                      {dict.checkout.promoApply}
                    </Button>
                  </div>
                  {(promoMsg || (promo && discount === 0)) && (
                    <p role="status" className="mt-2 text-sm font-medium text-danger">{promoMsg ?? dict.checkout.promoGone}</p>
                  )}
                </div>
              )}
              {activePromo && (
                <div className="mb-1 space-y-1 text-sm text-muted">
                  <div className="flex justify-between"><span>{dict.checkout.subtotal}</span><span className="tabular-nums">{formatPrice(subtotalCents, locale)}</span></div>
                  <div className="flex justify-between font-semibold text-ok"><span>{dict.checkout.discount}</span><span className="tabular-nums">−{formatPrice(discount, locale)}</span></div>
                </div>
              )}
              <div className="flex items-baseline justify-between">
                <span className="font-semibold text-muted">{dict.cart.total}</span>
                <span className="heading text-3xl tabular-nums">{formatPrice(payableCents, locale)}</span>
              </div>
            </div>
            <div className="mt-3 empty:hidden">
              <CartMessage />
            </div>
            {estimate && (
              <p className="mt-3 flex items-center gap-2 rounded-[10px] bg-accent-soft px-3 py-2.5 text-sm font-semibold text-accent-ink">
                <Clock className="size-4 shrink-0" aria-hidden />
                {estimate}
              </p>
            )}
          </section>

          {(blockedMessage || belowMin || error || invalidCount > 0) && (
            <p role="alert" className="flex items-start gap-2 rounded-card border border-danger/30 bg-danger-soft p-3.5 text-sm font-semibold text-danger">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {error ?? blockedMessage ?? (invalidCount > 0 ? dict.cart.fixHint : fmt(dict.checkout.minOrder, { price: formatPrice(tenant.minOrderCents, locale) }))}
            </p>
          )}

          {wantsDelivery ? (
            <p className="rounded-card border border-line bg-surface p-4 text-sm leading-snug text-muted">{dict.checkout.deliveryNote}</p>
          ) : (
            <Button type="submit" size="lg" full loading={submitting} disabled={!!blockedMessage || belowMin || !service || invalidCount > 0}>
              {submitting
                ? dict.checkout.sending
                : method === 'online'
                  ? fmt(dict.pay.pay, { price: formatPrice(payableCents, locale) })
                  : `${dict.checkout.confirm} · ${formatPrice(payableCents, locale)}`}
            </Button>
          )}
        </aside>
      </div>
    </form>
  );
}

function ChoiceCard({
  active,
  onClick,
  icon,
  title,
  hint,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        'flex items-start gap-3.5 rounded-card border-2 p-4 text-left transition',
        active ? 'border-accent bg-accent-soft' : 'border-line bg-bg hover:border-ink/30',
      )}
    >
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-full', active ? 'bg-accent text-accent-fg' : 'bg-ink/[0.07] text-ink')}>
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[16px] font-bold leading-tight">{title}</span>
        {hint && <span className="mt-1 block text-sm leading-snug text-muted">{hint}</span>}
      </span>
    </button>
  );
}

/**
 * Vignette de choix du mode : le titre en haut sur une seule ligne, l'icône bien centrée au milieu.
 * Trois vignettes de même taille côte à côte, y compris sur téléphone.
 */
function ModeTile({ active, onClick, icon, title }: { active: boolean; onClick: () => void; icon: React.ReactNode; title: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        'flex min-h-[7.5rem] flex-col items-center justify-between gap-3 rounded-card border-2 px-1 py-3.5 text-center transition active:scale-[0.97] sm:min-h-[8.5rem] sm:py-4',
        active ? 'border-accent bg-accent-soft shadow-sm' : 'border-line bg-bg hover:border-ink/30',
      )}
    >
      <span className="w-full whitespace-nowrap text-[13px] font-bold leading-tight tracking-tight sm:text-[16px] sm:tracking-normal">{title}</span>
      <span className={cn('grid size-14 place-items-center rounded-full transition sm:size-16', active ? 'bg-accent text-accent-fg' : 'bg-ink/[0.07] text-ink')}>{icon}</span>
    </button>
  );
}
