'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveAnnouncements, type AnnouncementsInput } from '@/app/actions/admin/announcements';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Card } from './ui';
import { useToast } from './toast';

/** Bandeau en haut du site + message dans le panier : ce qui change souvent, sans toucher au design. */
export function AnnouncementsEditor({ slug, initial }: { slug: string; initial: AnnouncementsInput }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [v, setV] = useState(initial);
  const dirty = useMemo(() => JSON.stringify(v) !== JSON.stringify(initial), [v, initial]);

  const save = () =>
    start(async () => {
      const res = await saveAnnouncements(slug, v);
      if (!res.ok) return toast(res.error, 'error');
      toast('Annonces enregistrées — visibles tout de suite');
      router.refresh();
    });

  return (
    <div className="space-y-6">
      <Card title="Bandeau d’information" description="Un message tout en haut de ton site, vu par tous les clients : promo du jour, plat épuisé, délai exceptionnel… Laisse vide pour ne rien afficher.">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Message (français)" htmlFor="n-fr">
              <Input id="n-fr" value={v.notice.text.fr} maxLength={140} onChange={(e) => setV((p) => ({ ...p, notice: { ...p.notice, text: { ...p.notice.text, fr: e.target.value } } }))} placeholder="Ex. Aujourd’hui : le tacos XL est offert dès 20 € !" />
            </Field>
            <Field label="Anglais" htmlFor="n-en">
              <Input id="n-en" value={v.notice.text.en ?? ''} maxLength={140} onChange={(e) => setV((p) => ({ ...p, notice: { ...p.notice, text: { ...p.notice.text, en: e.target.value } } }))} placeholder="E.g. Today: free XL tacos from €20!" />
            </Field>
          </div>
          <Field label="Affiché jusqu’au (inclus)" hint="Facultatif — le bandeau disparaît de lui-même après cette date." htmlFor="n-until">
            <Input id="n-until" type="date" value={v.notice.until} onChange={(e) => setV((p) => ({ ...p, notice: { ...p.notice, until: e.target.value } }))} className="w-48" />
          </Field>
        </div>
      </Card>

      <Card title="Message dans le panier" description="Une petite phrase vue au moment de commander : « sauce maison offerte dès 15 € », « pensez à votre boisson »… Laisse vide pour ne rien afficher.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Message (français)" htmlFor="c-fr">
            <Input id="c-fr" value={v.cartMessage.fr} maxLength={140} onChange={(e) => setV((p) => ({ ...p, cartMessage: { ...p.cartMessage, fr: e.target.value } }))} />
          </Field>
          <Field label="Anglais" htmlFor="c-en">
            <Input id="c-en" value={v.cartMessage.en ?? ''} maxLength={140} onChange={(e) => setV((p) => ({ ...p, cartMessage: { fr: p.cartMessage.fr, en: e.target.value } }))} />
          </Field>
        </div>
      </Card>

      <div className="sticky bottom-4 z-20 flex items-center justify-between gap-3 rounded-card border border-line bg-surface/95 px-4 py-3 shadow-sm backdrop-blur">
        <p className="text-sm font-semibold text-muted">{dirty ? 'Modifications non enregistrées' : 'Tout est enregistré'}</p>
        <Button onClick={save} loading={pending} disabled={!dirty}>
          Enregistrer les annonces
        </Button>
      </div>
    </div>
  );
}
