'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Ban, Unlock } from 'lucide-react';
import { setDeviceBlocked } from '@/app/actions/service';
import { Button } from '@/components/ui/button';
import { useToast } from './toast';

/** Bloquer l'appareil d'une fausse commande, ou le débloquer. */
export function OrderDevice({ slug, orderId, blocked }: { slug: string; orderId: string; blocked: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      loading={pending}
      onClick={() => {
        if (!blocked && !window.confirm('Bloquer l’appareil qui a passé cette commande ? Il ne pourra plus commander chez vous. Les autres téléphones ne sont pas concernés.')) return;
        start(async () => {
          const res = await setDeviceBlocked(slug, orderId, !blocked);
          if (!res.ok) return toast(res.error === 'forbidden' ? 'Action non autorisée.' : 'Action impossible.', 'error');
          toast(blocked ? 'Appareil débloqué' : 'Appareil bloqué : il ne peut plus commander chez vous');
          router.refresh();
        });
      }}
    >
      {blocked ? <Unlock className="size-4" aria-hidden /> : <Ban className="size-4" aria-hidden />}
      {blocked ? 'Débloquer cet appareil' : 'Bloquer cet appareil'}
    </Button>
  );
}
