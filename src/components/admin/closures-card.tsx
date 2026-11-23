'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { saveClosures, type ClosuresInput } from '@/app/actions/admin/closures';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Card } from './ui';
import { useToast } from './toast';

const fmt = (ymd: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${ymd}T00:00:00Z`));

/** Fermetures exceptionnelles : le site les annonce dès l'arrivée et refuse les commandes pendant la période. */
export function ClosuresCard({ slug, initial, today }: { slug: string; initial: ClosuresInput; today: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [list, setList] = useState<ClosuresInput>(initial);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [fr, setFr] = useState('');
  const [en, setEn] = useState('');

  const persist = (next: ClosuresInput, message: string) =>
    start(async () => {
      const res = await saveClosures(slug, next);
      if (!res.ok) return toast(res.error, 'error');
      setList(next);
      toast(message);
      router.refresh();
    });

  const add = () => {
    if (to < from) return toast('La date de fin doit être après la date de début.', 'error');
    const reason = fr.trim() ? { fr: fr.trim(), ...(en.trim() ? { en: en.trim() } : {}) } : null;
    const next = [...list, { from, to, reason }].sort((a, b) => a.from.localeCompare(b.from));
    persist(next, 'Fermeture enregistrée — annoncée sur le site');
    setFr('');
    setEn('');
  };

  return (
    <Card title="Fermetures exceptionnelles" description="Congés, travaux, jour férié : le site l’annonce dès l’arrivée du client et aucune commande n’est acceptée pendant cette période.">
      {list.length === 0 ? (
        <p className="mb-5 flex items-center gap-2 text-sm text-muted">
          <CalendarOff className="size-4" aria-hidden />
          Aucune fermeture prévue.
        </p>
      ) : (
        <ul className="mb-5 divide-y divide-line rounded-card border border-line">
          {list.map((c, i) => (
            <li key={`${c.from}-${i}`} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold">{c.from === c.to ? fmt(c.from) : `${fmt(c.from)} → ${fmt(c.to)}`}</p>
                {c.reason && <p className="truncate text-sm text-muted">{c.reason.fr}</p>}
              </div>
              <button
                type="button"
                aria-label="Supprimer cette fermeture"
                disabled={pending}
                onClick={() => persist(list.filter((_, j) => j !== i), 'Fermeture supprimée')}
                className="grid size-10 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Du" htmlFor="cl-from">
          <Input id="cl-from" type="date" min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} />
        </Field>
        <Field label="Jusqu’au (inclus)" htmlFor="cl-to">
          <Input id="cl-to" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label="Motif affiché (français)" hint="Facultatif — ex. Congés annuels" htmlFor="cl-fr">
          <Input id="cl-fr" value={fr} maxLength={80} onChange={(e) => setFr(e.target.value)} />
        </Field>
        <Field label="Motif affiché (anglais)" hint="Facultatif — ex. Annual leave" htmlFor="cl-en">
          <Input id="cl-en" value={en} maxLength={80} onChange={(e) => setEn(e.target.value)} />
        </Field>
      </div>
      <div className="mt-5">
        <Button onClick={add} loading={pending} disabled={!from || !to}>
          <Plus className="size-4" aria-hidden />
          Ajouter la fermeture
        </Button>
      </div>
    </Card>
  );
}
