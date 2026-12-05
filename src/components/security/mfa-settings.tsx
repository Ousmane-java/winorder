'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, ShieldCheck, ShieldAlert, Smartphone, Trash2 } from 'lucide-react';
import { confirmMfaEnrollment, removeMfaFactor, startMfaEnrollment } from '@/app/actions/mfa';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';

type Factor = { id: string; name: string; createdAt: string };
type Pending = { factorId: string; qr: string; secret: string };

const date = (iso: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

/** « Mon compte » → double authentification : activer, ajouter un second appareil, retirer un appareil. */
export function MfaSettings({ factors, required, next }: { factors: Factor[]; required: boolean; next: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [enroll, setEnroll] = useState<Pending | null>(null);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const active = factors.length > 0;

  const begin = () =>
    start(async () => {
      setMessage(null);
      const res = await startMfaEnrollment();
      if (!res.ok) return setMessage({ tone: 'error', text: res.error });
      setEnroll({ factorId: res.factorId, qr: res.qr, secret: res.secret });
      setCode('');
    });

  const confirm = () =>
    start(async () => {
      if (!enroll) return;
      const res = await confirmMfaEnrollment(enroll.factorId, code);
      if (!res.ok) return setMessage({ tone: 'error', text: res.error });
      setEnroll(null);
      setMessage({ tone: 'ok', text: 'Double authentification activée. Elle te sera demandée à chaque connexion.' });
      router.refresh();
    });

  const remove = (f: Factor) => {
    if (!window.confirm(`Retirer « ${f.name} » ? Tu ne pourras plus l’utiliser pour te connecter.`)) return;
    start(async () => {
      const res = await removeMfaFactor(f.id);
      if (!res.ok) return setMessage({ tone: 'error', text: res.error });
      setMessage({ tone: 'ok', text: 'Appareil retiré.' });
      router.refresh();
    });
  };

  return (
    <section className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-sm" aria-labelledby="mfa-title">
      <div className="flex items-start gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-full ${active ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}`}>
          {active ? <ShieldCheck className="size-5" aria-hidden /> : <ShieldAlert className="size-5" aria-hidden />}
        </span>
        <div>
          <h2 id="mfa-title" className="text-base font-extrabold">
            Double authentification {active ? 'activée' : required ? 'obligatoire' : 'non activée'}
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {active
              ? 'Pour entrer, il faut ton mot de passe ET le code de ton application. Un mot de passe volé ne suffit plus.'
              : required
                ? 'Elle est obligatoire pour ton compte : active-la pour continuer.'
                : 'Ajoute une protection : même si ton mot de passe est volé, personne ne pourra entrer sans ton téléphone. Recommandé.'}
          </p>
        </div>
      </div>

      {factors.length > 0 && (
        <ul className="divide-y divide-line rounded-[12px] border border-line">
          {factors.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-3.5 py-2.5">
              <Smartphone className="size-4 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block truncate font-semibold">{f.name}</span>
                <span className="text-xs text-muted">Ajouté le {date(f.createdAt)}</span>
              </span>
              <button
                type="button"
                onClick={() => remove(f)}
                disabled={pending}
                aria-label={`Retirer ${f.name}`}
                className="grid size-9 place-items-center rounded-full text-muted transition hover:bg-danger-soft hover:text-danger disabled:opacity-50"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {enroll ? (
        <div className="space-y-4 rounded-[12px] border border-accent/30 bg-accent-soft/40 p-4">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Ouvre une application d’authentification (Google Authenticator, Microsoft Authenticator, 1Password, Authy…).</li>
            <li>Scanne ce QR code, ou saisis la clé ci-dessous.</li>
            <li>Saisis le code à 6 chiffres qu’elle affiche.</li>
          </ol>
          <div className="mx-auto w-44 rounded-[12px] bg-white p-2">
            {/* QR code fourni par Supabase (SVG en data: URL) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={enroll.qr} alt="QR code à scanner avec ton application d’authentification" className="size-full" />
          </div>
          <p className="text-center text-xs text-muted">
            Clé de secours à saisir à la main : <code className="select-all break-all rounded bg-white px-1.5 py-0.5 font-mono text-[12px] text-ink">{enroll.secret}</code>
          </p>
          <Field label="Code à 6 chiffres" htmlFor="mfa-code">
            <Input
              id="mfa-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              className="h-12 text-center text-xl font-bold tracking-[0.4em]"
            />
          </Field>
          <div className="flex gap-2">
            <Button onClick={confirm} loading={pending} disabled={code.length !== 6} full>
              Activer
            </Button>
            <Button variant="secondary" onClick={() => setEnroll(null)} disabled={pending}>
              Annuler
            </Button>
          </div>
        </div>
      ) : (
        <Button variant={active ? 'secondary' : 'primary'} onClick={begin} loading={pending} full>
          {active ? 'Ajouter un autre appareil' : 'Activer la double authentification'}
        </Button>
      )}

      {active && factors.length < 2 && (
        <p className="text-xs text-muted">Conseil : enregistre aussi un second appareil (ou une seconde application) pour ne pas être bloqué si tu perds ton téléphone.</p>
      )}

      {message && (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-[10px] px-3 py-2.5 text-sm font-medium ${message.tone === 'error' ? 'bg-danger-soft text-danger' : 'bg-ok-soft text-ok'}`}
        >
          {message.tone === 'error' ? <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />}
          {message.text}
        </p>
      )}

      {active && next && (
        <Link href={next} className="block text-center text-sm font-semibold text-accent underline-offset-4 hover:underline">
          Continuer
        </Link>
      )}
    </section>
  );
}
