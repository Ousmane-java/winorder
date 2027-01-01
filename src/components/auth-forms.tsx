'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Eye, EyeOff, MailCheck } from 'lucide-react';
import { changePassword, requestPasswordReset, setNewPassword, signOutEverywhere, type FormState } from '@/app/actions/auth';
import { PASSWORD_HINT } from '@/lib/password';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';

const initial: FormState = { error: null };

function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      {message}
    </p>
  );
}

function PasswordInput({ id, name, label, autoComplete, hint }: { id: string; name: string; label: string; autoComplete: string; hint?: string }) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <div className="relative">
        <Input id={id} name={name} type={show ? 'text' : 'password'} autoComplete={autoComplete} required className="pr-11" />
        <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Masquer' : 'Afficher'} className="absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-ink">
          {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
        </button>
      </div>
    </Field>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initial);
  if (state.done) {
    return (
      <div className="space-y-3 rounded-card border border-line bg-surface p-6 text-center shadow-sm" role="status">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-ok-soft text-ok">
          <MailCheck className="size-6" aria-hidden />
        </span>
        <h2 className="text-lg font-extrabold">Vérifie ta boîte mail</h2>
        <p className="text-sm text-muted">Si cette adresse correspond à un compte, tu vas recevoir un lien pour choisir un nouveau mot de passe. Il est valable une heure. Pense à regarder les courriers indésirables.</p>
        <Link href="/login" className="inline-block pt-1 text-sm font-semibold text-accent underline-offset-4 hover:underline">Retour à la connexion</Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-sm">
      <Field label="Adresse e-mail de ton compte" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
      </Field>
      <ErrorBox message={state.error} />
      <Button type="submit" full size="lg" loading={pending}>Recevoir le lien</Button>
      <p className="text-center text-sm"><Link href="/login" className="font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">Retour à la connexion</Link></p>
    </form>
  );
}

export function ResetForm() {
  const [state, action, pending] = useActionState(setNewPassword, initial);
  return (
    <form action={action} className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-sm">
      <PasswordInput id="password" name="password" label="Nouveau mot de passe" autoComplete="new-password" hint={PASSWORD_HINT} />
      <PasswordInput id="confirm" name="confirm" label="Répète-le" autoComplete="new-password" />
      <ErrorBox message={state.error} />
      <Button type="submit" full size="lg" loading={pending}>Enregistrer et me connecter</Button>
    </form>
  );
}

export function AccountForm({ forced, home }: { forced: boolean; home: string }) {
  const [state, action, pending] = useActionState(changePassword, initial);
  return (
    <form action={action} className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-sm">
      {forced && (
        <p className="rounded-[10px] bg-warn-soft px-3 py-2.5 text-sm font-semibold text-warn">
          Ton mot de passe est temporaire : choisis le tien pour continuer.
        </p>
      )}
      <PasswordInput id="current" name="current" label={forced ? 'Mot de passe temporaire reçu' : 'Mot de passe actuel'} autoComplete="current-password" />
      <PasswordInput id="password" name="password" label="Nouveau mot de passe" autoComplete="new-password" hint={PASSWORD_HINT} />
      <PasswordInput id="confirm" name="confirm" label="Répète le nouveau mot de passe" autoComplete="new-password" />
      <ErrorBox message={state.error} />
      {state.done && (
        <p role="status" className="flex items-center gap-2 rounded-[10px] bg-ok-soft px-3 py-2.5 text-sm font-semibold text-ok">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden />
          Mot de passe changé.{' '}
          <Link href={home} className="underline underline-offset-4">Continuer</Link>
        </p>
      )}
      <Button type="submit" full size="lg" loading={pending}>Changer mon mot de passe</Button>
    </form>
  );
}

export function SignOutEverywhere() {
  return (
    <form action={signOutEverywhere}>
      <Button type="submit" variant="secondary" full>Me déconnecter de tous mes appareils</Button>
    </form>
  );
}
