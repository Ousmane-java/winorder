'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, MessageCircle, Phone } from 'lucide-react';
import { updateLead } from '@/app/actions/leads';
import { Button } from '@/components/ui/button';
import { Badge, Select, Textarea } from '@/components/ui/field';

export type Lead = {
  id: string;
  createdAt: string;
  name: string;
  snack: string;
  city: string | null;
  phone: string | null;
  email: string | null;
  method: string | null;
  message: string | null;
  source: string | null;
  status: 'new' | 'contacted' | 'demo_done' | 'won' | 'lost';
  note: string;
};

const STATUS: Record<Lead['status'], { label: string; tone: 'accent' | 'warn' | 'ok' | 'neutral' }> = {
  new: { label: 'Nouvelle', tone: 'warn' },
  contacted: { label: 'Contactée', tone: 'accent' },
  demo_done: { label: 'Démo faite', tone: 'accent' },
  won: { label: 'Client', tone: 'ok' },
  lost: { label: 'Perdue', tone: 'neutral' },
};

const METHOD: Record<string, string> = {
  phone: 'Par téléphone',
  messages: 'Messages privés (WhatsApp, Instagram…)',
  platform: 'Une plateforme de livraison',
  website: 'Un site existant',
  none: 'Pas de commande en ligne',
  other: 'Autre',
};

export function LeadList({ leads }: { leads: Lead[] }) {
  if (leads.length === 0) {
    return <p className="mt-10 rounded-card border border-dashed border-line p-8 text-center text-muted">Aucune demande pour l’instant.</p>;
  }
  return (
    <ul className="mt-8 space-y-4">
      {leads.map((l) => (
        <LeadCard key={`${l.id}:${l.status}:${l.note}`} lead={l} />
      ))}
    </ul>
  );
}

function LeadCard({ lead }: { lead: Lead }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [status, setStatus] = useState(lead.status);
  const [note, setNote] = useState(lead.note);
  const dirty = status !== lead.status || note !== lead.note;
  const digits = lead.phone?.replace(/[^\d]/g, '') ?? '';
  const date = new Date(lead.createdAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <li className="rounded-card border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-lg font-extrabold">{lead.snack}</p>
          <p className="text-sm text-muted">
            {lead.name}
            {lead.city ? ` · ${lead.city}` : ''} · {date}
          </p>
        </div>
        <Badge tone={STATUS[lead.status].tone}>{STATUS[lead.status].label}</Badge>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {lead.phone && (
          <a href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold hover:border-ink/30">
            <Phone className="size-3.5" aria-hidden />
            {lead.phone}
          </a>
        )}
        {digits.length >= 8 && (
          <a href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold hover:border-ink/30">
            <MessageCircle className="size-3.5" aria-hidden />
            WhatsApp
          </a>
        )}
        {lead.email && (
          <a href={`mailto:${lead.email}`} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold hover:border-ink/30">
            <Mail className="size-3.5" aria-hidden />
            {lead.email}
          </a>
        )}
      </div>

      {(lead.method || lead.message) && (
        <dl className="mt-3 space-y-1 text-sm">
          {lead.method && (
            <div>
              <dt className="inline font-semibold">Prend ses commandes : </dt>
              <dd className="inline text-muted">{METHOD[lead.method] ?? lead.method}</dd>
            </div>
          )}
          {lead.message && <p className="rounded-[10px] bg-bg px-3 py-2 text-ink/90">« {lead.message} »</p>}
        </dl>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-[11rem_1fr]">
        <Select aria-label="Statut" value={status} onChange={(e) => setStatus(e.target.value as Lead['status'])}>
          {Object.entries(STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </Select>
        <Textarea aria-label="Note" placeholder="Note (ce qui a été dit, prochaine étape…)" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} />
      </div>
      {dirty && (
        <div className="mt-3 flex justify-end">
          <Button
            size="sm"
            loading={pending}
            onClick={() =>
              start(async () => {
                const res = await updateLead({ id: lead.id, status, note });
                if (res.ok) router.refresh();
              })
            }
          >
            Enregistrer
          </Button>
        </div>
      )}
    </li>
  );
}
