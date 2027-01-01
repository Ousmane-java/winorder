'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Megaphone, Trash2 } from 'lucide-react';
import { createAnnouncement, deleteAnnouncement, setAnnouncementActive } from '@/app/actions/console';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/admin/toast';

export function AnnouncementForm({ tenants }: { tenants: { slug: string; name: string }[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [level, setLevel] = useState<'info' | 'warning' | 'critical'>('info');
  const [tenant, setTenant] = useState('');
  const [hours, setHours] = useState(24);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Titre" htmlFor="an-title">
        <Input id="an-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Ex. Maintenance ce soir à 23 h" />
      </Field>
      <Field label="Destinataires" htmlFor="an-tenant">
        <Select id="an-tenant" value={tenant} onChange={(e) => setTenant(e.target.value)}>
          <option value="">Tous les restaurants</option>
          {tenants.map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Importance" htmlFor="an-level">
        <Select id="an-level" value={level} onChange={(e) => setLevel(e.target.value as typeof level)}>
          <option value="info">Information</option>
          <option value="warning">À noter</option>
          <option value="critical">Important</option>
        </Select>
      </Field>
      <Field label="Visible pendant (heures, 0 = jusqu’à retrait)" htmlFor="an-hours">
        <Input id="an-hours" type="number" min={0} max={1440} value={hours} onChange={(e) => setHours(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="w-32" />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Message (facultatif)" htmlFor="an-body">
          <Textarea id="an-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={600} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Button
          loading={pending}
          disabled={title.trim().length === 0}
          onClick={() =>
            start(async () => {
              const r = await createAnnouncement({ title, body, level, tenant, hours });
              if (!r.ok) return toast(r.error, 'error');
              setTitle('');
              setBody('');
              toast('Annonce publiée : les restaurants la voient en haut de leur espace');
              router.refresh();
            })
          }
        >
          <Megaphone className="size-4" aria-hidden />
          Publier l’annonce
        </Button>
      </div>
    </div>
  );
}

export function AnnouncementRow({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-3">
      <label className="flex items-center gap-2 text-sm font-semibold">
        <Switch label="Annonce visible" checked={active} onChange={(v) => start(async () => { const r = await setAnnouncementActive(id, v); if (!r.ok) toast(r.error, 'error'); router.refresh(); })} disabled={pending} />
        {active ? 'Visible' : 'Masquée'}
      </label>
      <button
        type="button"
        aria-label="Supprimer l’annonce"
        disabled={pending}
        onClick={() => {
          if (!window.confirm('Supprimer cette annonce ?')) return;
          start(async () => {
            const r = await deleteAnnouncement(id);
            if (!r.ok) toast(r.error, 'error');
            router.refresh();
          });
        }}
        className="grid size-9 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger"
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
    </div>
  );
}
