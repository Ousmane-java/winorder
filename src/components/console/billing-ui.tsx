'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { BellRing, CheckCircle2, Pencil } from 'lucide-react';
import { markBillingStatus, recordBillingPayment, saveBilling, sendPaymentReminder } from '@/app/actions/console';
import type { BillingLine } from '@/lib/data/platform';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/admin/toast';

const euros = (c: number) => (c / 100).toFixed(2).replace('.', ',');
const parseEuros = (v: string) => Number(v.replace(',', '.').replace(/\s/g, ''));

/** Actions d'une ligne d'échéance : encaisser, relancer, modifier l'abonnement. */
export function BillingActions({ line }: { line: BillingLine }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<'none' | 'pay' | 'edit'>('none');

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, okMsg: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return toast(r.error ?? 'Action impossible.', 'error');
      toast(okMsg);
      setMode('none');
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {line.status !== 'none' && line.dueCents > 0 && line.nextBillingAt && (
          <Button size="sm" onClick={() => setMode(mode === 'pay' ? 'none' : 'pay')}>
            <CheckCircle2 className="size-4" aria-hidden />
            Encaissé
          </Button>
        )}
        {line.nextBillingAt && line.dueCents > 0 && (
          <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => sendPaymentReminder(line.slug), 'Rappel affiché dans l’espace du restaurant')}>
            <BellRing className="size-4" aria-hidden />
            Rappel
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setMode(mode === 'edit' ? 'none' : 'edit')}>
          <Pencil className="size-4" aria-hidden />
          Modifier
        </Button>
      </div>
      {mode === 'pay' && <PayForm line={line} pending={pending} onSubmit={(v) => run(() => recordBillingPayment(line.slug, v), 'Paiement enregistré, échéance suivante calculée')} />}
      {mode === 'edit' && <EditForm line={line} pending={pending} run={run} />}
    </div>
  );
}

function PayForm({ line, pending, onSubmit }: { line: BillingLine; pending: boolean; onSubmit: (v: Parameters<typeof recordBillingPayment>[1]) => void }) {
  const [amount, setAmount] = useState(euros(line.dueCents));
  const [method, setMethod] = useState<'transfer' | 'card' | 'cash' | 'other'>('transfer');
  const [note, setNote] = useState('');
  return (
    <div className="grid gap-3 rounded-card border border-line bg-bg p-4 sm:grid-cols-4">
      <Field label="Montant reçu (€)" htmlFor={`amt-${line.slug}`}>
        <Input id={`amt-${line.slug}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label="Moyen" htmlFor={`m-${line.slug}`}>
        <Select id={`m-${line.slug}`} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
          <option value="transfer">Virement</option><option value="card">Carte</option><option value="cash">Espèces</option><option value="other">Autre</option>
        </Select>
      </Field>
      <Field label="Note" htmlFor={`n-${line.slug}`} >
        <Input id={`n-${line.slug}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </Field>
      <div className="flex items-end">
        <Button
          loading={pending}
          full
          onClick={() => onSubmit({ kind: 'subscription', amountEuros: parseEuros(amount) || 0, dueDate: line.nextBillingAt!, method, note, advance: true })}
        >
          Enregistrer
        </Button>
      </div>
      <p className="text-xs text-muted sm:col-span-4">L’échéance du {line.nextBillingAt} passe au mois suivant et le compte repasse « à jour ».</p>
    </div>
  );
}

function EditForm({ line, pending, run }: { line: BillingLine; pending: boolean; run: (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => void }) {
  const [plan, setPlan] = useState(line.plan ?? '');
  const [status, setStatus] = useState<Exclude<BillingLine['status'], 'none'>>(line.status === 'none' ? 'trial' : line.status);
  const [setup, setSetup] = useState(euros(line.setupCents));
  const [monthly, setMonthly] = useState(euros(line.monthlyCents));
  const [marketing, setMarketing] = useState(euros(line.marketingCents));
  const [started, setStarted] = useState(line.startedAt ?? '');
  const [next, setNext] = useState(line.nextBillingAt ?? '');
  const [end, setEnd] = useState(line.contractEnd ?? '');
  const [note, setNote] = useState(line.note);
  return (
    <div className="grid gap-3 rounded-card border border-line bg-bg p-4 sm:grid-cols-4">
      <Field label="Formule" htmlFor={`p-${line.slug}`}><Input id={`p-${line.slug}`} value={plan} onChange={(e) => setPlan(e.target.value)} maxLength={40} placeholder="ex. Essentiel" /></Field>
      <Field label="Statut" htmlFor={`s-${line.slug}`}>
        <Select id={`s-${line.slug}`} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="trial">Essai</option><option value="active">À jour</option><option value="past_due">Impayé</option><option value="cancelled">Résilié</option>
        </Select>
      </Field>
      <Field label="Mise en place (€)" htmlFor={`su-${line.slug}`}><Input id={`su-${line.slug}`} inputMode="decimal" value={setup} onChange={(e) => setSetup(e.target.value)} /></Field>
      <Field label="Abonnement / mois (€)" htmlFor={`mo-${line.slug}`}><Input id={`mo-${line.slug}`} inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} /></Field>
      <Field label="Marketing / mois (€)" htmlFor={`ma-${line.slug}`}><Input id={`ma-${line.slug}`} inputMode="decimal" value={marketing} onChange={(e) => setMarketing(e.target.value)} /></Field>
      <Field label="Début" htmlFor={`st-${line.slug}`}><Input id={`st-${line.slug}`} type="date" value={started} onChange={(e) => setStarted(e.target.value)} /></Field>
      <Field label="Prochaine échéance" htmlFor={`nx-${line.slug}`}><Input id={`nx-${line.slug}`} type="date" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
      <Field label="Fin de contrat" htmlFor={`en-${line.slug}`}><Input id={`en-${line.slug}`} type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      <Field label="Note interne" htmlFor={`no-${line.slug}`} ><Textarea id={`no-${line.slug}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} className="sm:col-span-3" /></Field>
      <div className="flex items-end sm:col-span-1">
        <Button
          full
          loading={pending}
          onClick={() =>
            run(
              () => saveBilling(line.slug, { plan, status, setupEuros: parseEuros(setup) || 0, monthlyEuros: parseEuros(monthly) || 0, marketingEuros: parseEuros(marketing) || 0, startedAt: started, nextBillingAt: next, contractEnd: end, note }),
              'Facturation enregistrée',
            )
          }
        >
          Enregistrer
        </Button>
      </div>
    </div>
  );
}

/** Raccourci pour passer un abonnement en impayé / à jour sans ouvrir le formulaire. */
export function QuickStatus({ slug, status }: { slug: string; status: BillingLine['status'] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  if (status === 'none') return null;
  const next: 'active' | 'past_due' = status === 'past_due' ? 'active' : 'past_due';
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await markBillingStatus(slug, next);
          if (!r.ok) return toast(r.error, 'error');
          router.refresh();
        })
      }
      className="text-xs font-bold text-muted underline-offset-4 hover:text-ink hover:underline"
    >
      {status === 'past_due' ? 'Marquer à jour' : 'Marquer impayé'}
    </button>
  );
}
