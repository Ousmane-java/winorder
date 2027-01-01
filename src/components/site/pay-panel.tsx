'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { AlertCircle, Banknote, Lock, ShieldCheck, TestTube2, Timer } from 'lucide-react';
import { checkPayment, payAtCounterInstead, payWithDemoCard, startPayment } from '@/app/actions/payments';
import type { PaymentSession } from '@/lib/payments/orders';
import { fmt } from '@/i18n/dictionaries';
import { cn, formatPrice } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useSite } from './site-context';

const stripeCache = new Map<string, Promise<Stripe | null>>();
/** Le paiement vit sur le compte Stripe du snack : Stripe.js doit l'annoncer. */
const getStripePromise = (key: string, accountId: string) => {
  const id = `${key}:${accountId}`;
  let p = stripeCache.get(id);
  if (!p) {
    p = loadStripe(key, { stripeAccount: accountId });
    stripeCache.set(id, p);
  }
  return p;
};

type Props = {
  token: string;
  amountCents: number;
  payBy: string | null;
  canSwitchToCounter: boolean;
  /** Appelé quand le paiement est confirmé, ou quand la commande a changé d'état (expirée, passée au comptoir…). */
  onSettled: () => void;
};

export function PayPanel({ token, amountCents, payBy, canSwitchToCounter, onSettled }: Props) {
  const { dict, locale } = useSite();
  const [session, setSession] = useState<PaymentSession | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [accent, setAccent] = useState<{ accent: string; text: string; bg: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [switching, startSwitch] = useTransition();

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
    setAccent({ accent: v('--c-accent', '#E4572E'), text: v('--c-text', '#1b1b1b'), bg: v('--c-surface', '#ffffff') });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await startPayment(token);
        if (cancelled) return;
        if (res.ok) {
          setSession(res.session);
          setState('ready');
        } else if (res.error === 'unavailable') {
          setState('unavailable');
        } else {
          onSettled();
        }
      } catch {
        if (!cancelled) setState('unavailable');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, onSettled]);

  return (
    <div ref={root} className="rounded-card border border-line bg-surface p-5 text-left md:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="heading flex items-center gap-2 text-xl">
          <Lock className="size-4 text-accent-ink" aria-hidden />
          {dict.pay.title}
        </h2>
        <span className="heading text-2xl tabular-nums">{formatPrice(amountCents, locale)}</span>
      </div>

      {payBy && <Countdown payBy={payBy} onEnd={onSettled} />}

      {state === 'loading' && (
        <div className="space-y-3" aria-busy="true" aria-label={dict.pay.preparing}>
          <div className="h-11 animate-pulse rounded-[10px] bg-ink/[0.07]" />
          <div className="h-11 animate-pulse rounded-[10px] bg-ink/[0.07]" />
          <p className="text-sm text-muted">{dict.pay.preparing}</p>
        </div>
      )}

      {state === 'unavailable' && (
        <p role="alert" className="flex items-start gap-2 rounded-[10px] bg-danger-soft p-3.5 text-sm font-semibold text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {dict.pay.unavailable}
        </p>
      )}

      {state === 'ready' && session?.provider === 'stripe' && accent && (
        <Elements
          stripe={getStripePromise(session.publishableKey, session.accountId)}
          options={{
            clientSecret: session.clientSecret,
            locale,
            appearance: {
              // le thème « stripe » : les champs tels qu'on les connaît sur les pages de paiement Stripe
              theme: 'stripe',
              variables: {
                colorPrimary: accent.accent,
                colorText: accent.text,
                colorBackground: accent.bg,
                borderRadius: '10px',
                // la fenêtre de Stripe est un cadre à part : « inherit » y donnait une police à empattements
                fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
              },
            },
          }}
        >
          <StripeForm token={token} amountCents={amountCents} onSettled={onSettled} />
        </Elements>
      )}

      {state === 'ready' && session?.provider === 'demo' && <DemoForm token={token} amountCents={amountCents} onSettled={onSettled} />}

      {canSwitchToCounter && (
        <button
          type="button"
          disabled={switching}
          onClick={() =>
            startSwitch(async () => {
              await payAtCounterInstead(token);
              onSettled();
            })
          }
          className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-muted underline-offset-4 transition hover:text-ink hover:underline disabled:opacity-50"
        >
          <Banknote className="size-4" aria-hidden />
          {dict.pay.toCounter}
        </button>
      )}
    </div>
  );
}

function Countdown({ payBy, onEnd }: { payBy: string; onEnd: () => void }) {
  const { dict } = useSite();
  const [left, setLeft] = useState(() => Math.max(0, Date.parse(payBy) - Date.now()));
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, Date.parse(payBy) - Date.now())), 1000);
    return () => clearInterval(t);
  }, [payBy]);
  useEffect(() => {
    if (left === 0) onEnd();
  }, [left, onEnd]);
  const m = Math.floor(left / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  return (
    <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-muted">
      <Timer className="size-4" aria-hidden />
      {fmt(dict.pay.timeLeft, { time: `${m}:${String(s).padStart(2, '0')}` })}
    </p>
  );
}

function StripeForm({ token, amountCents, onSettled }: { token: string; amountCents: number; onSettled: () => void }) {
  const { dict, locale } = useSite();
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [complete, setComplete] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setError(null);
    const result = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: `${window.location.origin}${window.location.pathname}` },
      redirect: 'if_required',
    });
    if (result.error) {
      setError(result.error.type === 'card_error' || result.error.type === 'validation_error' ? (result.error.message ?? dict.pay.failed) : dict.pay.failed);
      setBusy(false);
      return;
    }
    // le navigateur dit « payé » : on vérifie auprès de Stripe avant de le croire
    let status = await checkPayment(token);
    for (let i = 0; i < 4 && status === 'pending'; i++) {
      await new Promise((r) => setTimeout(r, 1200));
      status = await checkPayment(token);
    }
    setBusy(false);
    if (status === 'failed') setError(dict.pay.failed);
    else onSettled();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {/* portefeuilles : Apple Pay / Google Pay s'affichent d'eux-mêmes quand l'appareil les gère et que le domaine est enregistré chez Stripe (voir docs/PAIEMENT.md) */}
      <PaymentElement options={{ layout: 'tabs', wallets: { applePay: 'auto', googlePay: 'auto', link: 'never' } }} onChange={(ev) => setComplete(ev.complete)} />
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-[10px] bg-danger-soft p-3 text-sm font-semibold text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      <Button type="submit" size="lg" full loading={busy} disabled={!stripe || !elements || !complete}>
        {busy ? dict.pay.paying : fmt(dict.pay.pay, { price: formatPrice(amountCents, locale) })}
      </Button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
        <ShieldCheck className="size-3.5" aria-hidden />
        {dict.pay.secure}
      </p>
    </form>
  );
}

const CARD_FIELD = 'h-12 w-full min-w-0 bg-transparent px-3.5 text-base tabular-nums outline-none placeholder:text-muted focus:bg-accent-soft';

function DemoForm({ token, amountCents, onSettled }: { token: string; amountCents: number; onSettled: () => void }) {
  const { dict, locale } = useSite();
  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const format = (v: string) => v.replace(/\D/g, '').slice(0, 16).replace(/(.{4})/g, '$1 ').trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await new Promise((r) => setTimeout(r, 900)); // le temps que le paiement « parte à la banque »
      const res = await payWithDemoCard(token, number);
      if (res === 'paid' || res === 'closed') {
        onSettled();
        return;
      }
      setError(res === 'declined' ? dict.pay.declined : dict.pay.invalidCard);
    } catch {
      setError(dict.pay.failed);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="flex items-center gap-2 rounded-[10px] bg-warn-soft px-3 py-2.5 text-sm font-semibold text-warn">
        <TestTube2 className="size-4 shrink-0" aria-hidden />
        {dict.pay.demoBanner}
      </p>
      {/* même disposition que chez Stripe : numéro, puis expiration et code dans un seul bloc */}
      <fieldset>
        <legend className="mb-1.5 text-sm font-bold">{dict.pay.cardInfo}</legend>
        <div className="overflow-hidden rounded-[10px] border border-line bg-surface shadow-sm">
          <input
            inputMode="numeric"
            autoComplete="off"
            value={number}
            onChange={(e) => setNumber(format(e.target.value))}
            placeholder="4242 4242 4242 4242"
            aria-label={dict.pay.cardNumber}
            aria-invalid={error !== null}
            className={cn(CARD_FIELD, 'border-b border-line')}
          />
          <div className="grid grid-cols-2">
            <input inputMode="numeric" placeholder="12 / 34" defaultValue="12 / 34" aria-label={dict.pay.expiry} className={cn(CARD_FIELD, 'border-r border-line')} tabIndex={-1} />
            <input inputMode="numeric" placeholder="123" defaultValue="123" aria-label={dict.pay.cvc} className={CARD_FIELD} tabIndex={-1} />
          </div>
        </div>
      </fieldset>
      <button type="button" onClick={() => setNumber('4242 4242 4242 4242')} className="inline-flex min-h-11 items-center text-sm font-bold text-accent-ink underline-offset-4 hover:underline">
        {dict.pay.fillTest}
      </button>
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-[10px] bg-danger-soft p-3 text-sm font-semibold text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      <Button type="submit" size="lg" full loading={busy} disabled={number.replace(/\D/g, '').length < 16}>
        {busy ? dict.pay.paying : fmt(dict.pay.pay, { price: formatPrice(amountCents, locale) })}
      </Button>
    </form>
  );
}
