'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, KeyRound, ShieldCheck, ShieldOff, UserX } from 'lucide-react';
import { resetUserPassword, setOperator, setUserBanned } from '@/app/actions/console';
import { useToast } from '@/components/admin/toast';

type Props = { id: string; email: string; isOperator: boolean; banned: boolean; isSelf: boolean };

/** Actions sur un compte : nouveau mot de passe temporaire, suspension, rang d'opérateur. */
export function UserActions({ id, email, isOperator, banned, isSelf }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [temp, setTemp] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return toast(r.error ?? 'Action impossible.', 'error');
      toast(ok);
      router.refresh();
    });

  if (isSelf) return <span className="text-xs text-muted">C’est vous</span>;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (!window.confirm(`Générer un nouveau mot de passe temporaire pour ${email} ? L’ancien ne marchera plus.`)) return;
            start(async () => {
              const r = await resetUserPassword(id);
              if (!r.ok) return toast(r.error, 'error');
              setTemp(r.password);
            });
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-bold hover:border-ink/30"
        >
          <KeyRound className="size-3.5" aria-hidden />
          Mot de passe
        </button>
        {!isOperator && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (banned || window.confirm(`Suspendre ${email} ? Le compte ne pourra plus se connecter.`)) act(() => setUserBanned(id, !banned), banned ? 'Compte rétabli' : 'Compte suspendu');
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-bold hover:border-ink/30"
          >
            <UserX className="size-3.5" aria-hidden />
            {banned ? 'Rétablir' : 'Suspendre'}
          </button>
        )}
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            const msg = isOperator ? `Retirer le rang d’opérateur à ${email} ?` : `Donner à ${email} le rang d’OPÉRATEUR ? Il verra et pourra modifier TOUTE la plateforme.`;
            if (window.confirm(msg)) act(() => setOperator(id, !isOperator), isOperator ? 'Rang retiré' : 'Rang accordé');
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-bold hover:border-ink/30"
        >
          {isOperator ? <ShieldOff className="size-3.5" aria-hidden /> : <ShieldCheck className="size-3.5" aria-hidden />}
          {isOperator ? 'Retirer opérateur' : 'Rendre opérateur'}
        </button>
      </div>
      {temp && (
        <div className="rounded-[10px] border border-warn/40 bg-warn-soft p-3 text-sm" role="status">
          <p className="font-bold text-warn">Mot de passe temporaire (affiché une seule fois)</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <code className="rounded bg-surface px-2 py-1 font-mono text-[13px] font-bold">{temp}</code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(temp);
                setCopied(true);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-warn/40 px-2.5 py-1 text-xs font-bold text-warn"
            >
              {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              {copied ? 'Copié' : 'Copier'}
            </button>
          </div>
          <p className="mt-1.5 text-xs text-muted">Transmettez-le de façon sûre. La personne devra en choisir un nouveau dès sa première connexion.</p>
        </div>
      )}
    </div>
  );
}
