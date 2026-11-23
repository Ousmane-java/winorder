'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, Send, TriangleAlert } from 'lucide-react';
import { createTicket, markTicketRead, replyAsTenant } from '@/app/actions/support';
import type { TenantTicket } from '@/lib/data/platform';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge, Field, Input, Select, Textarea } from '@/components/ui/field';

const CATEGORIES = [
  ['outage', 'Une panne ou un bug'],
  ['payment', 'Un problème de paiement'],
  ['orders', 'Un souci avec des commandes'],
  ['menu', 'Ma carte, mes prix, mes photos'],
  ['other', 'Autre chose'],
] as const;
const STATUS: Record<string, [string, 'warn' | 'accent' | 'ok']> = { open: ['Ouverte', 'warn'], in_progress: ['En cours', 'accent'], resolved: ['Résolue', 'ok'] };

function ago(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'à l’instant';
  if (s < 3600) return 'il y a ' + Math.floor(s / 60) + ' min';
  if (s < 86400) return 'il y a ' + Math.floor(s / 3600) + ' h';
  return 'il y a ' + Math.floor(s / 86400) + ' j';
}

/** Espace Support d'un snack : écrire à l'équipe Winorder, suivre les réponses. */
export function SupportCenter({ slug, tickets }: { slug: string; tickets: TenantTicket[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number][0]>('outage');
  const [urgent, setUrgent] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [reply, setReply] = useState('');

  const toggle = (t: TenantTicket) => {
    const next = open === t.id ? null : t.id;
    setOpen(next);
    if (next && t.tenantUnread) void markTicketRead(slug, t.id).then(() => router.refresh());
  };

  return (
    <div className="space-y-6">
      <section className="rounded-card border border-line bg-surface p-5">
        <h2 className="text-base font-bold">Écrire à Winorder</h2>
        <p className="mt-1 text-sm text-muted">Un problème, une question ? On te répond ici, tu verras un badge dans ton menu.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="C’est à propos de…" htmlFor="sp-cat">
            <Select id="sp-cat" value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
              {CATEGORIES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Sujet" htmlFor="sp-subject">
            <Input id="sp-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} placeholder="Ex. L’écran de cuisine ne sonne plus" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Explique-nous" htmlFor="sp-msg">
              <Textarea id="sp-msg" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={4000} />
            </Field>
          </div>
          <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold sm:col-span-2">
            <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="size-4 accent-[var(--c-accent)]" />
            <TriangleAlert className="size-4 text-danger" aria-hidden />
            C’est urgent : je ne peux plus prendre de commandes
          </label>
        </div>
        {error && (
          <p role="alert" className="mt-4 rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">
            {error}
          </p>
        )}
        {sent && (
          <p role="status" className="mt-4 rounded-[10px] bg-ok-soft px-3 py-2.5 text-sm font-semibold text-ok">
            Message envoyé. Nous te répondons ici.
          </p>
        )}
        <div className="mt-4">
          <Button
            loading={pending}
            disabled={subject.trim().length === 0 || message.trim().length === 0}
            onClick={() =>
              start(async () => {
                setError(null);
                setSent(false);
                const r = await createTicket(slug, { category, priority: urgent ? 'urgent' : 'normal', subject, message });
                if (!r.ok) return setError(r.error);
                setSubject('');
                setMessage('');
                setUrgent(false);
                setSent(true);
                router.refresh();
              })
            }
          >
            <Send className="size-4" aria-hidden />
            Envoyer
          </Button>
        </div>
      </section>

      <section aria-label="Mes conversations">
        <h2 className="mb-3 text-base font-bold">Mes conversations</h2>
        {tickets.length === 0 ? (
          <p className="rounded-card border border-dashed border-line p-6 text-center text-sm text-muted">Aucune conversation pour l’instant.</p>
        ) : (
          <ul className="space-y-3">
            {tickets.map((t) => {
              const [label, tone] = STATUS[t.status] ?? ['?', 'warn' as const];
              const isOpen = open === t.id;
              return (
                <li key={t.id} className="overflow-hidden rounded-card border border-line bg-surface">
                  <button type="button" onClick={() => toggle(t)} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-5 py-4 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        {t.tenantUnread && <span className="size-2.5 rounded-full bg-danger" aria-label="Nouvelle réponse" />}
                        <span className="truncate font-bold">{t.subject}</span>
                      </span>
                      <span className="text-xs text-muted">{ago(t.updatedAt)}</span>
                    </span>
                    {t.priority === 'urgent' && <Badge tone="danger">Urgent</Badge>}
                    <Badge tone={tone}>{label}</Badge>
                    <ChevronDown className={cn('size-5 text-muted transition', isOpen && 'rotate-180')} aria-hidden />
                  </button>
                  {isOpen && (
                    <div className="space-y-3 border-t border-line p-5">
                      {t.messages.map((m) => (
                        <div key={m.id} className={cn('max-w-xl rounded-[12px] px-4 py-3', m.role === 'operator' ? 'bg-accent-soft' : 'ml-auto bg-ink/[0.05]')}>
                          <p className="mb-0.5 text-xs font-bold text-muted">{m.role === 'operator' ? 'Winorder' : 'Toi'} · {ago(m.at)}</p>
                          <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{m.body}</p>
                        </div>
                      ))}
                      {t.status !== 'resolved' && (
                        <div className="flex gap-2 pt-1">
                          <Textarea rows={2} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={4000} aria-label="Ta réponse" placeholder="Ta réponse…" />
                          <Button
                            loading={pending}
                            disabled={reply.trim().length === 0}
                            onClick={() =>
                              start(async () => {
                                const r = await replyAsTenant(slug, { ticketId: t.id, body: reply });
                                if (!r.ok) return setError(r.error);
                                setReply('');
                                router.refresh();
                              })
                            }
                          >
                            <Send className="size-4" aria-hidden />
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
