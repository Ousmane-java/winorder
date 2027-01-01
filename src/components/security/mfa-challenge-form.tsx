'use client';

import { useActionState } from 'react';
import { AlertCircle, ShieldCheck } from 'lucide-react';
import { signOut } from '@/app/actions/auth';
import { verifyMfaChallenge, type MfaState } from '@/app/actions/mfa';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';

/** Saisie du code à 6 chiffres de l'application d'authentification, après le mot de passe. */
export function MfaChallengeForm({ next, factors }: { next: string; factors: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<MfaState, FormData>(verifyMfaChallenge, { error: null });
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-sm">
        <input type="hidden" name="next" value={next} />
        <p className="flex items-start gap-2.5 rounded-[10px] bg-accent-soft px-3 py-2.5 text-sm font-medium text-accent">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          Ouvrez votre application d’authentification et saisissez le code à 6 chiffres.
        </p>
        {factors.length > 1 && (
          <Field label="Appareil" htmlFor="factorId">
            <Select id="factorId" name="factorId" defaultValue={factors[0]!.id}>
              {factors.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Code à 6 chiffres" htmlFor="code">
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoFocus
            className="h-12 text-center text-xl font-bold tracking-[0.4em]"
            aria-describedby={state.error ? 'mfa-error' : undefined}
          />
        </Field>
        {state.error && (
          <p id="mfa-error" role="alert" className="flex items-start gap-2 rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {state.error}
          </p>
        )}
        <Button type="submit" full size="lg" loading={pending}>
          Valider le code
        </Button>
      </form>
      <p className="text-center text-sm text-muted">
        Vous n’avez plus accès à votre application ? Contactez l’équipe Winorder : elle peut réinitialiser votre double authentification après avoir vérifié votre identité.
      </p>
      <form action={signOut} className="text-center">
        <button type="submit" className="text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
          Me déconnecter
        </button>
      </form>
    </div>
  );
}
