'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { cancelOrder } from '@/app/actions/service';
import { Button } from '@/components/ui/button';
import { useToast } from './toast';

export function OrderCancel({ slug, orderId, paid, online = false }: { slug: string; orderId: string; paid: boolean; online?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button variant="secondary" size="sm" onClick={() => setConfirming(true)}>
        {paid ? 'Annuler et rembourser' : 'Annuler la commande'}
      </Button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <Button
        variant="danger"
        size="sm"
        loading={pending}
        onClick={() =>
          start(async () => {
            const res = await cancelOrder(slug, orderId);
            if (!res.ok) {
              const message =
                res.error === 'forbidden'
                  ? 'Action non autorisée.'
                  : res.error === 'refund_failed'
                    ? 'Le remboursement a échoué : la commande n’a pas été annulée. Réessayez ou remboursez depuis Stripe.'
                    : 'La commande a déjà changé.';
              return toast(message, 'error');
            }
            toast(online ? 'Commande annulée — le client est remboursé automatiquement' : paid ? 'Commande annulée — pensez à rembourser le client en espèces' : 'Commande annulée');
            router.refresh();
          })
        }
      >
        {paid ? 'Oui, annuler et rembourser' : 'Oui, annuler'}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
        Non
      </Button>
    </span>
  );
}
