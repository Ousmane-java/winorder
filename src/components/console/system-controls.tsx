'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { OctagonAlert, Play, ShieldOff, Unlock } from 'lucide-react';
import { anonymizeOldOrders, runMaintenanceNow, setPlatformPause, unblockClient } from '@/app/actions/console';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { useToast } from '@/components/admin/toast';

/** Interrupteur général : coupe la prise de commande sur TOUTE la plateforme (panne grave, attaque, maintenance). */
export function KillSwitch({ paused, message }: { paused: boolean; message: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [text, setText] = useState(message);
  return (
    <div className="space-y-4">
      <p className={'flex items-start gap-3 rounded-card border px-4 py-3.5 text-[15px] font-semibold ' + (paused ? 'border-danger/40 bg-danger-soft text-danger' : 'border-line bg-bg text-ink/80')}>
        <OctagonAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
        {paused ? 'ACTIVÉ : aucune commande ne peut être passée, sur aucun restaurant.' : 'Désactivé : toutes les commandes passent normalement.'}
      </p>
      <Field label="Note interne (facultative)" htmlFor="kill-msg" hint="Rappel pour vous, jamais montré aux clients">
        <Input id="kill-msg" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} />
      </Field>
      <Button
        variant={paused ? 'primary' : 'danger'}
        loading={pending}
        onClick={() => {
          if (!paused && !window.confirm('Couper TOUTES les commandes de TOUS les restaurants maintenant ?')) return;
          start(async () => {
            const r = await setPlatformPause(!paused, text);
            if (!r.ok) return toast(r.error, 'error');
            toast(paused ? 'Commandes rétablies' : 'Commandes coupées sur toute la plateforme');
            router.refresh();
          });
        }}
      >
        {paused ? <Play className="size-4" aria-hidden /> : <ShieldOff className="size-4" aria-hidden />}
        {paused ? 'Rétablir les commandes' : 'Couper toutes les commandes'}
      </Button>
    </div>
  );
}

export function MaintenanceControls({ retentionDays }: { retentionDays: number }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [days, setDays] = useState(retentionDays);
  const [summary, setSummary] = useState<string | null>(null);
  return (
    <div className="space-y-5">
      <div>
        <Button
          variant="secondary"
          loading={pending}
          onClick={() =>
            start(async () => {
              const r = await runMaintenanceNow();
              if (!r.ok) return toast(r.error, 'error');
              setSummary(r.summary);
              router.refresh();
            })
          }
        >
          <Play className="size-4" aria-hidden />
          Lancer la maintenance maintenant
        </Button>
        {summary && <p className="mt-2 text-sm text-ok">{summary}</p>}
        <p className="mt-2 text-xs text-muted">Normalement automatique, une fois par jour : commandes oubliées, abonnements en retard, rappels, anonymisation.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Anonymiser les commandes de plus de (jours)" htmlFor="anon-days" hint="RGPD : supprime prénom, téléphone et notes, garde les chiffres">
          <Input id="anon-days" type="number" min={30} max={3650} value={days} onChange={(e) => setDays(Math.floor(Number(e.target.value) || 30))} className="w-32" />
        </Field>
        <Button
          variant="secondary"
          loading={pending}
          onClick={() => {
            if (!window.confirm('Anonymiser définitivement les données personnelles des commandes de plus de ' + days + ' jours ? Cette action est irréversible.')) return;
            start(async () => {
              const r = await anonymizeOldOrders(days);
              if (!r.ok) return toast(r.error, 'error');
              toast(r.count + ' commande(s) anonymisée(s)');
              router.refresh();
            });
          }}
        >
          Anonymiser maintenant
        </Button>
      </div>
    </div>
  );
}

export function UnblockButton({ ipHash }: { ipHash: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await unblockClient(ipHash);
          if (!r.ok) return toast(r.error, 'error');
          toast('Appareil débloqué');
          router.refresh();
        })
      }
      className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-bold hover:border-ink/30"
    >
      <Unlock className="size-3.5" aria-hidden />
      Débloquer
    </button>
  );
}
