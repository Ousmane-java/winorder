'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Eraser, Pause, Play, Trash2 } from 'lucide-react';
import { deleteTenantConsole, forceExpireOrders, purgeDemoOrders, setTenantOrdering, setTenantStatusConsole } from '@/app/actions/console';
import { PAUSE_REASONS } from '@/lib/pause-reasons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { useToast } from '@/components/admin/toast';

const STATUSES = [
  ['draft', 'Brouillon'],
  ['pending_review', 'À valider'],
  ['live', 'En ligne'],
  ['suspended', 'Suspendu'],
] as const;

export function SnackControls({ slug, status, orderingEnabled, isDemo }: { slug: string; status: string; orderingEnabled: boolean; isDemo: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState('');
  const [pausing, setPausing] = useState(false);
  const [reasonKey, setReasonKey] = useState<string>(PAUSE_REASONS[2].key);
  const [custom, setCustom] = useState('');

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return toast(r.error ?? 'Action impossible.', 'error');
      toast(ok);
      router.refresh();
    });

  const changeStatus = (next: string) => {
    if (next === status) return;
    if (next === 'suspended' && !window.confirm('Suspendre ce snack ? Son site disparaît immédiatement et plus aucune commande n’est possible.')) return;
    start(async () => {
      let r = await setTenantStatusConsole(slug, next);
      if (!r.ok && next === 'live' && window.confirm(`${r.error}\n\nPublier quand même ?`)) r = await setTenantStatusConsole(slug, next, true);
      if (!r.ok) return toast(r.error, 'error');
      toast('Statut mis à jour');
      router.refresh();
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm font-bold">Statut du snack</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Statut">
          {STATUSES.map(([key, label]) => (
            <button key={key} type="button" role="radio" aria-checked={status === key} disabled={pending} onClick={() => changeStatus(key)} className={`rounded-full border px-4 py-2 text-sm font-bold transition ${status === key ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:border-ink/30'}`}>
              {label}
            </button>
          ))}
        </div>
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
