'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, CheckCircle2, CircleAlert, Copy, Globe, RefreshCw, Star, Trash2 } from 'lucide-react';
import { addDomain, checkDomain, removeDomain, setPrimaryDomain } from '@/app/actions/admin/domains';
import type { DnsInstructions } from '@/lib/domains/instructions';
import { Button } from '@/components/ui/button';
import { Badge, Field, Input } from '@/components/ui/field';
import { useToast } from './toast';

export type DomainView = {
  id: string;
  domain: string;
  kind: 'generic' | 'custom';
  status: 'pending' | 'verified' | 'error';
  isPrimary: boolean;
  hostingState: 'manual' | 'pending' | 'ok' | 'error';
  hostingError: string | null;
  applePayState: 'manual' | 'registered' | 'error';
  lastCheckedAt: string | null;
  lastError: string | null;
  /** Enregistrements à créer chez l'hébergeur de domaine (absent pour une adresse automatique). */
  instructions: DnsInstructions | null;
};

type Report = { messages: string[]; txt: string; routing: string; verified: boolean; hostingMessage: string | null };

function CopyButton({ value, label }: { value: string; label: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copier ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          toast('Copie impossible : sélectionne le texte à la main.', 'error');
        }
      }}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-ink/[0.07] hover:text-ink"
    >
      {done ? <Check className="size-4 text-ok" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    </button>
  );
}

const ago = (iso: string | null) => (iso ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)) : null);

const statusBadge = (d: DomainView) =>
  d.status === 'verified' ? <Badge tone="ok">Actif</Badge> : d.status === 'error' ? <Badge tone="warn">À corriger</Badge> : <Badge tone="neutral">En attente</Badge>;

function hostingBadge(d: DomainView) {
  if (d.status !== 'verified') return null;
  if (d.hostingState === 'ok') return <Badge tone="ok">Hébergement actif</Badge>;
  if (d.hostingState === 'error') return <Badge tone="warn">Hébergement : erreur</Badge>;
  return <Badge tone="neutral">Activation par Winorder en cours</Badge>;
}

/** Gestion des domaines d'un snack : adresse automatique, domaines personnalisés, instructions DNS, vérification. */
export function DomainsPanel({ slug, publicUrl, domains, rootConfigured }: { slug: string; publicUrl: string; domains: DomainView[]; rootConfigured: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [input, setInput] = useState('');
  const [reports, setReports] = useState<Record<string, Report>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const generic = domains.find((d) => d.kind === 'generic');
  const custom = domains.filter((d) => d.kind === 'custom');

  const add = () =>
    start(async () => {
      const res = await addDomain(slug, input);
      if (!res.ok) return toast(res.error, 'error');
      toast('Domaine ajouté : suis les étapes ci-dessous');
      setInput('');
      router.refresh();
    });

  const check = async (id: string) => {
    setBusy(id);
    const res = await checkDomain(slug, id);
    setBusy(null);
    if (!res.ok) return toast(res.error, 'error');
    setReports((r) => ({ ...r, [id]: { messages: res.report.messages, txt: res.report.txt.state, routing: res.report.routing.state, verified: res.verified, hostingMessage: res.hostingMessage } }));
    toast(res.verified ? 'Domaine vérifié !' : 'Pas encore prêt : regarde le détail', res.verified ? 'ok' : 'error');
    router.refresh();
  };

  return (
    <div className="mt-4 space-y-4 border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-2 rounded-[12px] bg-bg px-3.5 py-3 text-sm">
        <Globe className="size-4 shrink-0 text-muted" aria-hidden />
        <span className="text-muted">{rootConfigured ? 'Adresse automatique :' : 'Adresse de ton site :'}</span>
        <code className="min-w-0 truncate font-semibold">{generic ? `https://${generic.domain}` : publicUrl}</code>
        <CopyButton value={generic ? `https://${generic.domain}` : publicUrl} label="l’adresse du site" />
      </div>

      {custom.map((d) => {
        const report = reports[d.id];
        return (
          <section key={d.id} className="rounded-card border border-line bg-surface p-4" aria-label={d.domain}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 truncate text-base font-extrabold">{d.domain}</p>
              {d.isPrimary && d.status === 'verified' && (
                <Badge tone="accent">
                  <Star className="mr-1 inline size-3" aria-hidden />
                  Principal
                </Badge>
              )}
              {statusBadge(d)}
              {hostingBadge(d)}
            </div>

            {d.status === 'verified' ? (
              <div className="mt-3 space-y-3">
                <p className="text-sm text-muted">
                  {d.hostingState === 'ok' ? (
                    <>
                      Ton site répond sur <strong className="text-ink">https://{d.domain}</strong>.
                    </>
                  ) : (
                    <>
                      Ton domaine est vérifié. L’équipe Winorder termine l’activation chez l’hébergeur (en général sous un jour ouvré). En attendant, partage et imprime ton adresse actuelle : <strong className="text-ink">https://{d.domain}</strong> ne répond pas encore.
                    </>
                  )}
                </p>
                {d.hostingError && <p className="rounded-[10px] bg-warn-soft px-3 py-2 text-sm text-warn">{d.hostingError}</p>}
                <div className="flex flex-wrap gap-2">
                  {!d.isPrimary && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        start(async () => {
                          const res = await setPrimaryDomain(slug, d.id);
                          if (!res.ok) return toast(res.error, 'error');
                          toast('Domaine principal mis à jour');
                          router.refresh();
                        })
                      }
                    >
                      Définir comme principal
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" loading={busy === d.id} onClick={() => check(d.id)}>
                    <RefreshCw className="size-4" aria-hidden />
                    Revérifier
                  </Button>
                </div>
              </div>
            ) : (
              d.instructions && (
                <div className="mt-3 space-y-4">
                  {d.lastError && d.status === 'error' && <p className="rounded-[10px] bg-warn-soft px-3 py-2 text-sm text-warn">{d.lastError}</p>}
                  <ol className="list-decimal space-y-1 pl-5 text-sm">
                    {d.instructions.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                  <div className="overflow-x-auto rounded-[12px] border border-line">
                    <table className="w-full min-w-[34rem] text-left text-sm">
                      <thead className="bg-bg text-xs font-bold uppercase tracking-wide text-muted">
                        <tr>
                          <th className="px-3 py-2">Type</th>
                          <th className="px-3 py-2">Nom court</th>
                          <th className="px-3 py-2">Valeur</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {d.instructions.records.map((r) => (
                          <tr key={`${r.type}-${r.host}-${r.value}`} className="align-top">
                            <td className="px-3 py-2.5 font-bold">{r.type}</td>
                            <td className="px-3 py-2.5">
                              <span className="flex items-center gap-1">
                                <code className="break-all">{r.name}</code>
                                <CopyButton value={r.name} label={`le nom ${r.name}`} />
                              </span>
                              <span className="mt-0.5 block text-xs text-muted">nom complet : {r.host}</span>
                            </td>
                            <td className="px-3 py-2.5">
                              <span className="flex items-center gap-1">
                                <code className="break-all">{r.value}</code>
                                <CopyButton value={r.value} label="la valeur" />
                              </span>
                              <span className="mt-0.5 block text-xs text-muted">{r.purpose}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <ul className="space-y-1 text-sm text-muted">
                    {d.instructions.tips.map((t) => (
                      <li key={t}>• {t}</li>
                    ))}
                  </ul>
                  {report && (
                    <ul className="space-y-1.5 rounded-[12px] bg-bg p-3 text-sm" aria-live="polite">
                      {report.messages.map((m) => (
                        <li key={m} className="flex items-start gap-2">
                          {report.verified ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />}
                          <span>{m}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button loading={busy === d.id} onClick={() => check(d.id)}>
                      <RefreshCw className="size-4" aria-hidden />
                      Vérifier maintenant
                    </Button>
                    {d.lastCheckedAt && <span className="text-xs text-muted">Dernière vérification : {ago(d.lastCheckedAt)}</span>}
                  </div>
                </div>
              )
            )}

            <div className="mt-3 flex justify-end border-t border-line pt-3">
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (!window.confirm(`Retirer ${d.domain} ? Ton site ne répondra plus sur cette adresse.`)) return;
                  start(async () => {
                    const res = await removeDomain(slug, d.id);
                    if (!res.ok) return toast(res.error, 'error');
                    toast('Domaine retiré');
                    router.refresh();
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-muted transition hover:bg-danger-soft hover:text-danger"
              >
                <Trash2 className="size-4" aria-hidden />
                Retirer ce domaine
              </button>
            </div>
          </section>
        );
      })}

      <div>
        <Field label="Ajouter ton propre nom de domaine" hint="Par exemple commande.monsnack.fr" htmlFor="new-domain">
          <div className="flex gap-2">
            <Input
              id="new-domain"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && input.trim()) {
                  e.preventDefault();
                  add();
                }
              }}
              placeholder="commande.monsnack.fr"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={253}
            />
            <Button onClick={add} loading={pending} disabled={!input.trim()}>
              Ajouter
            </Button>
          </div>
        </Field>
        <p className="mt-2 text-xs text-muted">
          Conseil : choisis un sous-domaine comme <strong>commande.monsnack.fr</strong> ou <strong>www.monsnack.fr</strong>. Ton site vitrine et tes e-mails professionnels (Zoho, Google…) ne sont pas touchés.
        </p>
      </div>
    </div>
  );
}
