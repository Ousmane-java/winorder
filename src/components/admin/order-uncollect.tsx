'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { uncollectOrder } from '@/app/actions/service';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { useToast } from './toast';

/**
 * « Annuler l'encaissement » (gérant seulement) : une commande marquée encaissée au comptoir par erreur redevient « à encaisser ».
 * Chaque annulation est tracée (qui, quand, raison). Elle n'existe pas pour une commande payée en ligne.
 */
export function OrderUncollect({ slug, orderId, number }: { slug: string; orderId: string; number: number }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');

  if (!open) {
    return (
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Annuler l’encaissement
      </Button>
    );
  }
  return (
    <div className="space-y-3 rounded-card border border-line bg-surface p-4">
      <p className="text-sm font-semibold">
        La commande #{number} redeviendra « à encaisser » et ne sera plus comptée dans votre chiffre d’affaires. Si elle est déjà en préparation, la cuisine la verra de nouveau en attente de paiement.
      </p>
      <label className="block">
        <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">Raison (facultatif)</span>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Ex. encaissée par erreur" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="danger"
          size="sm"
          loading={pending}
          onClick={() =>
            start(async () => {
              const res = await uncollectOrder(slug, orderId, reason);
              if (!res.ok) {
                const message =
                  res.error === 'forbidden'
                    ? 'Seul un gérant peut annuler un encaissement.'
                    : res.error === 'invalid'
                      ? 'Cette commande ne peut pas être remise « à encaisser » (payée en ligne ou déjà remise).'
                      : 'La commande a déjà changé.';
                return toast(message, 'error');
              }
              toast(`Encaissement de la commande #${number} annulé`);
              setOpen(false);
              router.refresh();
            })
          }
        >
          Oui, annuler l’encaissement
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Non
        </Button>
      </div>
    </div>
  );
}
