'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Eraser, Pause, Play, Trash2 } from 'lucide-react';
import { deleteTenantConsole, forceExpireOrders, purgeDemoOrders, setTenantOrdering } from '@/app/actions/console';
import { changeTenantState } from '@/app/actions/console-onboarding';
import { canTransition, MIN_REASON_LENGTH, nextActions, STATE_INFO, type TenantState } from '@/lib/onboarding/states';
import { PAUSE_REASONS } from '@/lib/pause-reasons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { useToast } from '@/components/admin/toast';

export function SnackControls({ slug, status, orderingEnabled, isDemo }: { slug: string; status: string; orderingEnabled: boolean; isDemo: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState('');
  const [pausing, setPausing] = useState(false);
  const [reasonKey, setReasonKey] = useState<string>(PAUSE_REASONS[2].key);
  const [custom, setCustom] = useState('');
  // changement d'état en cours : raison à saisir (pause, suspension, archivage) ou confirmation d'une mise en ligne forcée
  const [pendingState, setPendingState] = useState<{ to: TenantState; label: string; force: boolean; blockers: string[] } | null>(null);
  const [stateReason, setStateReason] = useState('');

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return toast(r.error ?? 'Action impossible.', 'error');
      toast(ok);
      router.refresh();
    });

  const applyState = (to: TenantState, label: string, reason?: string, force = false) =>
    start(async () => {
      const r = await changeTenantState(slug, to, { reason, force });
      if (!r.ok) {
        if ('blockers' in r && r.blockers && r.blockers.length > 0 && to === 'live') {
          setPendingState({ to, label: 'Mettre en ligne malgré tout', force: true, blockers: r.blockers.map((b) => `${b.label} : ${b.detail}`) });
          return;
        }
        return toast(r.error, 'error');
      }
      setPendingState(null);
      setStateReason('');
      toast(`Le snack est maintenant « ${STATE_INFO[to].label.toLowerCase()} »`);
      router.refresh();
    });

  const chooseState = (to: TenantState, label: string) => {
    const v = canTransition(status, to);
    if (v.ok && v.needsReason) {
      setStateReason('');
      return setPendingState({ to, label, force: false, blockers: [] });
    }
    setPendingState(null);
    applyState(to, label);
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="mb-1 text-sm font-bold">État du snack : {STATE_INFO[status as TenantState]?.label ?? status}</p>
        <p className="mb-3 text-sm text-muted">{STATE_INFO[status as TenantState]?.hint}</p>
        <div className="flex flex-wrap gap-2">
          {nextActions(status).map((a) => (
            <Button key={a.to} variant={a.tone === 'primary' ? 'primary' : a.tone === 'danger' ? 'danger' : 'secondary'} size="sm" disabled={pending} onClick={() => chooseState(a.to, a.label)}>
              {a.label}
            </Button>
          ))}
        </div>
        {pendingState && (
          <div className="mt-3 space-y-3 rounded-card border border-line bg-bg p-4">
            {pendingState.blockers.length > 0 && (
              <div>
                <p className="text-sm font-bold text-danger">Points bloquants :</p>
                <ul className="mt-1 list-disc pl-5 text-sm text-ink/80">{pendingState.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
              </div>
            )}
            <label className="block">
              <span className="mb-1.5 block text-sm font-bold">
                {pendingState.force ? 'Pourquoi publier malgré tout ?' : pendingState.to === 'archived' ? 'Pourquoi archiver ce snack ?' : pendingState.to === 'suspended' ? 'Pourquoi suspendre ce snack ?' : 'Pourquoi le mettre en pause ?'}{' '}
                <span className="font-normal text-muted">(conservé dans l’historique, jamais montré aux clients)</span>
              </span>
              <Input value={stateReason} onChange={(e) => setStateReason(e.target.value)} maxLength={300} autoFocus />
            </label>
            <div className="flex gap-2">
              <Button size="sm" variant={pendingState.to === 'live' ? 'primary' : 'danger'} loading={pending} disabled={stateReason.trim().length < MIN_REASON_LENGTH} onClick={() => applyState(pendingState.to, pendingState.label, stateReason, pendingState.force)}>
                {pendingState.label}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPendingState(null)}>Annuler</Button>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" loading={pending} onClick={() => (orderingEnabled ? setPausing((v) => !v) : run(() => setTenantOrdering(slug, true), 'Commandes réactivées'))}>
          {orderingEnabled ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          {orderingEnabled ? 'Mettre les commandes en pause' : 'Réactiver les commandes'}
        </Button>
        <Button variant="secondary" size="sm" loading={pending} onClick={() => run(() => forceExpireOrders(slug), 'Commandes oubliées expirées')}>
          <Eraser className="size-4" aria-hidden />
          Faire expirer les commandes oubliées
        </Button>
        {isDemo && (
          <Button
            variant="secondary"
            size="sm"
            loading={pending}
            onClick={() => {
              if (window.confirm('Supprimer TOUTES les commandes de ce snack de démonstration ?')) run(() => purgeDemoOrders(slug), 'Commandes de démonstration supprimées');
            }}
          >
            <Eraser className="size-4" aria-hidden />
            Vider les commandes de démo
          </Button>
        )}
      </div>

      {pausing && orderingEnabled && (
        <div className="space-y-3 rounded-card border border-warn/40 bg-warn-soft/60 p-4">
          <p className="text-sm font-bold">Message affiché aux clients dès leur arrivée sur le site</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Raison de la pause">
            {PAUSE_REASONS.map((r) => (
              <button key={r.key} type="button" role="radio" aria-checked={reasonKey === r.key} onClick={() => setReasonKey(r.key)} className={`rounded-full border px-3 py-1.5 text-left text-sm font-semibold transition ${reasonKey === r.key ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:border-ink/30'}`}>
                {r.fr}
              </button>
            ))}
            <button type="button" role="radio" aria-checked={reasonKey === 'custom'} onClick={() => setReasonKey('custom')} className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${reasonKey === 'custom' ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:border-ink/30'}`}>
              Mon propre message
            </button>
          </div>
          {reasonKey === 'custom' && <Input aria-label="Message pour les clients" value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={200} placeholder="Ex. Un problème technique est en cours de résolution." />}
          <Button
            size="sm"
            loading={pending}
            disabled={reasonKey === 'custom' && custom.trim().length === 0}
            onClick={() => {
              const preset = PAUSE_REASONS.find((r) => r.key === reasonKey);
              const reason = preset ? { fr: preset.fr, en: preset.en } : { fr: custom.trim() };
              run(() => setTenantOrdering(slug, false, reason), 'Commandes en pause : les clients en sont informés');
              setPausing(false);
            }}
          >
            <Pause className="size-4" aria-hidden />
            Confirmer la pause
          </Button>
        </div>
      )}

      <details className="rounded-card border border-danger/30 bg-danger-soft/50 p-4">
        <summary className="cursor-pointer text-sm font-bold text-danger">Zone dangereuse : supprimer ce snack</summary>
        <p className="mt-3 text-sm text-ink/80">
          Supprime définitivement le snack, sa carte, ses commandes et ses comptes rattachés. Le snack doit être hors ligne, et refusé s’il a des paiements récents. Exporte ses données avant.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Input aria-label="Recopie l’adresse du snack pour confirmer" placeholder={`Recopie « ${slug} » pour confirmer`} value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} className="max-w-xs" />
          <Button variant="danger" size="sm" disabled={confirmDelete !== slug} loading={pending} onClick={() => run(() => deleteTenantConsole(slug, confirmDelete), 'Snack supprimé')}>
            <Trash2 className="size-4" aria-hidden />
            Supprimer définitivement
          </Button>
        </div>
      </details>
    </div>
  );
}
