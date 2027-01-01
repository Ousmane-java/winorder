'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Send } from 'lucide-react';
import { replyToTicket } from '@/app/actions/console';
import { Button } from '@/components/ui/button';
import { Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/admin/toast';

/** Réponse de l'opérateur à un snack, avec le nouveau statut de la conversation. */
export function TicketReply({ id, status }: { id: string; status: 'open' | 'in_progress' | 'resolved' }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [body, setBody] = useState('');
  const [next, setNext] = useState<'open' | 'in_progress' | 'resolved'>(status === 'open' ? 'in_progress' : status);

  return (
    <div className="space-y-3 rounded-card border border-line bg-surface p-4">
      <label htmlFor="reply" className="text-sm font-bold">
        Votre réponse
      </label>
      <Textarea id="reply" rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} placeholder="Écrivez au restaurant : il verra votre message en haut de son espace." />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold">
          Après l’envoi :
          <Select value={next} onChange={(e) => setNext(e.target.value as typeof next)} className="w-44">
            <option value="open">Ouverte</option>
            <option value="in_progress">En cours</option>
            <option value="resolved">Résolue</option>
          </Select>
        </label>
        <Button
          loading={pending}
          disabled={body.trim().length === 0}
          onClick={() =>
            start(async () => {
              const r = await replyToTicket({ id, body, status: next });
              if (!r.ok) return toast(r.error, 'error');
              setBody('');
              toast('Réponse envoyée');
              router.refresh();
            })
          }
        >
          <Send className="size-4" aria-hidden />
          Envoyer
        </Button>
      </div>
    </div>
  );
}
