'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { resetUserMfa, setTenantMfaPolicy } from '@/app/actions/security';
import { Select } from '@/components/ui/field';
import { useToast } from '@/components/admin/toast';

const LABELS: Record<string, string> = {
  off: 'Recommandée (bandeau pour les gérants)',
  managers: 'Obligatoire pour les gérants',
  all: 'Obligatoire pour tous les comptes du restaurant',
};

export function PolicySelect({ slug, value }: { slug: string; value: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [current, setCurrent] = useState(value);
  return (
    <Select
      aria-label={`Double authentification pour ${slug}`}
      value={current}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value;
        const before = current;
        setCurrent(next);
        start(async () => {
          const res = await setTenantMfaPolicy(slug, next);
          if (!res.ok) {
            setCurrent(before);
            return toast(res.error, 'error');
          }
          toast('Réglage enregistré');
          router.refresh();
        });
      }}
      className="max-w-sm"
    >
      {Object.entries(LABELS).map(([k, label]) => (
        <option key={k} value={k}>
          {label}
        </option>
      ))}
    </Select>
  );
}

export function MfaStatus({ has }: { has: boolean }) {
  return has ? (
    <span className="inline-flex items-center gap-1 text-xs font-bold text-ok">
      <ShieldCheck className="size-3.5" aria-hidden /> activée
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs font-bold text-muted">
      <ShieldOff className="size-3.5" aria-hidden /> non activée
    </span>
  );
}

export function ResetMfaButton({ userId, email }: { userId: string; email: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(`Réinitialiser la double authentification de ${email} ?\n\nÀ faire seulement après avoir vérifié son identité. Ses appareils seront retirés.`)) return;
        start(async () => {
          const res = await resetUserMfa(userId);
          if (!res.ok) return toast(res.error, 'error');
          toast('Double authentification réinitialisée');
          router.refresh();
        });
      }}
      className="rounded-full border border-line px-3 py-1 text-xs font-bold transition hover:border-danger hover:text-danger disabled:opacity-50"
    >
      Réinitialiser
    </button>
  );
}
