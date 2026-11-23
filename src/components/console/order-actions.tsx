'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Ban, XCircle } from 'lucide-react';
import { blockClientFromOrder, cancelOrderConsole } from '@/app/actions/console';
import { useToast } from '@/components/admin/toast';

/** Actions sur une commande depuis la console : annuler (remboursement automatique si payée en ligne) ou bloquer l'appareil. */
export function OrderRowActions({ id, active, paid, online, hasDevice }: { id: string; slug?: string; active: boolean; paid: boolean; online: boolean; hasDevice: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {active && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            const reason = window.prompt(
              online && paid ? 'Annuler cette commande payée en ligne : le client est remboursé automatiquement. Raison (obligatoire, journalisée) :' : 'Annuler cette commande. Raison (obligatoire, journalisée) :',
            );
            if (reason === null) return;
            start(async () => {
              const r = await cancelOrderConsole(id, reason);
              if (!r.ok) return toast(r.error, 'error');
              toast(online && paid ? 'Commande annulée, client remboursé' : 'Commande annulée');
              router.refresh();
            });
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-bold transition hover:border-ink/30"
        >
          <XCircle className="size-3.5" aria-hidden />
          {paid && online ? 'Annuler et rembourser' : 'Annuler'}
        </button>
      )}
      {hasDevice && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            const reason = window.prompt('Bloquer l’appareil qui a passé cette commande (fausses commandes, abus). Raison :', 'Fausses commandes');
            if (reason === null) return;
            start(async () => {
              const r = await blockClientFromOrder(id, reason);
              if (!r.ok) return toast(r.error, 'error');
              toast('Appareil bloqué : il ne peut plus commander');
              router.refresh();
            });
          }}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-muted transition hover:bg-danger-soft hover:text-danger"
        >
          <Ban className="size-3.5" aria-hidden />
          Bloquer
        </button>
      )}
    </div>
  );
}
