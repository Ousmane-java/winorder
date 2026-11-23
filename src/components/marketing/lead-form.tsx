'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Loader2 } from 'lucide-react';
import { requestDemo } from '@/app/actions/leads';
import type { Mk } from '@/lib/marketing/dictionary';
import { cn } from '@/lib/utils';
import { Rich } from './rich';

const field =
  'w-full rounded-2xl border border-mk-line bg-mk-bg/60 px-4 text-[15px] text-mk-ink placeholder:text-mk-muted/70 transition focus:border-mk-bronze focus:outline-none focus:ring-4 focus:ring-mk-bronze/15';

export function LeadForm({ t }: { t: Mk['form'] }) {
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const started = useRef<number>(0);

  useEffect(() => {
    started.current = Date.now();
  }, []);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (state === 'sending') return;
    const fd = new FormData(e.currentTarget);
    const text = (k: string) => String(fd.get(k) ?? '');
    setState('sending');
    setError(null);
    let res: Awaited<ReturnType<typeof requestDemo>>;
    try {
      res = await requestDemo({
        name: text('name'),
        snack: text('snack'),
        city: text('city'),
        phone: text('phone'),
        email: text('email'),
        method: text('method') || undefined,
        message: text('message'),
        source: t.source,
        consent: fd.get('consent') === 'on',
        company: text('company'),
        elapsedMs: Date.now() - started.current,
      });
    } catch {
      res = { ok: false, error: 'generic' };
    }
    if (res.ok) {
      setFirstName(text('name').trim().split(' ')[0] ?? '');
      setState('done');
    } else {
      setError(t.errors[res.error] ?? t.errors.generic!);
      setState('idle');
    }
  };

  if (state === 'done') {
    return (
      <div className="anim-rise rounded-[2rem] border border-mk-line bg-mk-card p-10 text-center md:p-14" role="status">
        <span className="anim-check mx-auto grid size-16 place-items-center rounded-full bg-mk-signal text-white">
          <Check className="size-8" strokeWidth={3} aria-hidden />
        </span>
        <h3 className="mk-serif mt-7 text-4xl">
          <Rich text={t.thanks.replace('{name}', firstName ? ` ${firstName}` : '')} />
        </h3>
        <p className="mx-auto mt-4 max-w-md text-[15.5px] leading-relaxed text-mk-muted">
          {t.thanksText}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-[2rem] border border-mk-line bg-mk-card p-6 md:p-10" aria-label={t.aria}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t.name} htmlFor="lf-name">
          <input id="lf-name" name="name" required maxLength={80} autoComplete="given-name" className={cn(field, 'h-14')} />
        </Field>
        <Field label={t.snack} htmlFor="lf-snack">
          <input id="lf-snack" name="snack" required maxLength={100} autoComplete="organization" className={cn(field, 'h-14')} />
        </Field>
        <Field label={t.city} htmlFor="lf-city">
          <input id="lf-city" name="city" maxLength={80} autoComplete="address-level2" className={cn(field, 'h-14')} />
        </Field>
        <Field label={t.phone} htmlFor="lf-phone">
          <input id="lf-phone" name="phone" type="tel" inputMode="tel" maxLength={30} autoComplete="tel" className={cn(field, 'h-14')} />
        </Field>
        <Field label={t.email} htmlFor="lf-email" className="sm:col-span-2">
          <input id="lf-email" name="email" type="email" maxLength={120} autoComplete="email" className={cn(field, 'h-14')} />
        </Field>
        <Field label={t.method} htmlFor="lf-method" className="sm:col-span-2">
          <select id="lf-method" name="method" defaultValue="" className={cn(field, 'h-14')}>
            {t.methods.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t.message} htmlFor="lf-message" className="sm:col-span-2">
          <textarea id="lf-message" name="message" rows={3} maxLength={600} className={cn(field, 'py-4')} />
        </Field>

        {/* champ piège : invisible pour un humain, rempli par les robots */}
        <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden>
          <label>
            {t.trap}
            <input name="company" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
      </div>

      <label className="mt-6 flex cursor-pointer items-start gap-3 text-[13.5px] leading-relaxed text-mk-muted">
        <input name="consent" type="checkbox" required className="mt-1 size-4 shrink-0 accent-[var(--m-bronze)]" />
        <span>
          {t.consentBefore}{' '}
          <Link href={t.privacyPath} className="font-medium text-mk-ink underline underline-offset-4">
            {t.consentLink}
          </Link>
          {t.consentAfter}
        </span>
      </label>

      {error && (
        <p role="alert" className="mt-5 rounded-2xl bg-mk-signal/10 px-4 py-3 text-sm font-medium text-mk-signal">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={state === 'sending'}
        className="group mt-7 inline-flex h-14 w-full items-center justify-center gap-3 rounded-full bg-mk-ink px-8 text-[15px] font-semibold text-mk-bg transition hover:opacity-90 disabled:opacity-60 sm:w-auto"
      >
        {state === 'sending' ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t.sending}
          </>
        ) : (
          <>
            {t.submit}
            <ArrowRight className="size-[18px] transition group-hover:translate-x-0.5" aria-hidden />
          </>
        )}
      </button>
      <p className="mt-4 text-xs text-mk-muted">{t.small}</p>
    </form>
  );
}

function Field({ label, htmlFor, children, className }: { label: string; htmlFor: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-2 block text-[13.5px] font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
