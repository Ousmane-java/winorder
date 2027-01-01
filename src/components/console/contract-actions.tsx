'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';
import { FileDown, FileText, Mail, Pencil, Trash2, Upload } from 'lucide-react';
import { applyContractTerms, changeContractStatus, deleteContractDraft } from '@/app/actions/contracts';
import type { ContractStatus } from '@/lib/contracts/types';
import { NEXT_STATUS } from '@/lib/contracts/types';
import { Button, ButtonLink, buttonClasses } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { useToast } from '@/components/admin/toast';

type Props = { id: string; number: string; status: ContractStatus; email: string; clientName: string; today: string; hasSignedFile: boolean; hasSnack: boolean };

/** Tout ce qu'on fait d'un contrat : le télécharger, l'envoyer, déposer la version signée, changer son état. */
export function ContractActions({ id, number, status, email, clientName, today, hasSignedFile, hasSnack }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [panel, setPanel] = useState<'none' | 'sign' | 'terminate' | 'delete' | 'cancel'>('none');
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState('');
  const [apply, setApply] = useState(true);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const can = (to: ContractStatus) => NEXT_STATUS[status].includes(to);

  const run = (fn: () => Promise<{ ok: boolean; error?: string; warning?: string }>, message: string, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return toast(res.error ?? 'Action impossible.', 'error');
      toast(res.warning ?? message, res.warning ? 'error' : 'ok');
      setPanel('none');
      if (after) after();
      else router.refresh();
    });

  const pdf = () => {
    const title = document.title;
    document.title = `Contrat-${number}`; // nom proposé pour le fichier PDF
    window.print();
    document.title = title;
  };

  const upload = async (chosen: File) => {
    setUploading(true);
    try {
      const url = `/console/contracts/${id}/signed`;
      const call = async (method: 'POST' | 'PUT', data: object) => {
        const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        const body = (await res.json().catch(() => ({}))) as { error?: string; path?: string; token?: string };
        return res.ok ? body : { error: body.error ?? 'Envoi impossible.' };
      };
      // le fichier part directement au stockage privé ; le serveur le vérifie ensuite
      const ticket = await call('POST', { type: chosen.type, size: chosen.size });
      let error = ticket.error;
      if (!error && ticket.path && ticket.token) {
        const sent = await getSupabaseBrowserClient().storage.from('contracts').uploadToSignedUrl(ticket.path, ticket.token, chosen, { contentType: chosen.type });
        error = sent.error ? 'Envoi impossible.' : (await call('PUT', { path: ticket.path })).error;
      }
      if (error) toast(error, 'error');
      else {
        toast('Exemplaire signé rangé');
        router.refresh();
      }
    } catch {
      toast('Envoi impossible.', 'error');
    }
    setUploading(false);
    if (file.current) file.current.value = '';
  };

  const mail = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Contrat Winorder ${number} à signer`)}&body=${encodeURIComponent(
    `Bonjour,\n\nVoici le contrat Winorder n° ${number} pour ${clientName}.\nMerci de le relire, de le signer (mention « Lu et approuvé » et cachet) et de me le renvoyer.\n\nJe reste disponible pour toute question.\n`,
  )}`;

  return (
    <div className="space-y-3 rounded-card border border-line bg-surface p-4 print:hidden">
      <div className="flex flex-wrap gap-2">
        <a href={`/console/contracts/${id}/word`} className={buttonClasses('primary', 'sm')} download>
          <FileText className="size-4" aria-hidden />
          Word
        </a>
        <Button size="sm" variant="secondary" onClick={pdf}>
          <FileDown className="size-4" aria-hidden />
          PDF
        </Button>
        <a href={mail} className={buttonClasses('secondary', 'sm')}>
          <Mail className="size-4" aria-hidden />
          Préparer l’e-mail
        </a>
        {status === 'draft' && (
          <ButtonLink href={`/console/contracts/${id}/edit`} size="sm" variant="secondary">
            <Pencil className="size-4" aria-hidden />
            Modifier
          </ButtonLink>
        )}
        {status !== 'draft' && status !== 'cancelled' && (
          <>
            <input ref={file} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            <Button size="sm" variant="secondary" loading={uploading} onClick={() => file.current?.click()}>
              <Upload className="size-4" aria-hidden />
              {hasSignedFile ? 'Remplacer la version signée' : 'Déposer la version signée'}
            </Button>
          </>
        )}
        {hasSignedFile && (
          <a href={`/console/contracts/${id}/signed`} className={buttonClasses('soft', 'sm')} download>
            Voir la version signée
          </a>
        )}
      </div>

      <p className="text-xs text-muted">PDF : dans la fenêtre d’impression, choisissez « Enregistrer au format PDF ». « Préparer l’e-mail » ouvre votre messagerie : joignez-y le fichier téléchargé.</p>

      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        {can('sent') && (
          <Button size="sm" loading={pending} onClick={() => run(() => changeContractStatus({ id, to: 'sent' }), 'Marqué comme envoyé')}>
            Je l’ai envoyé
          </Button>
        )}
        {can('signed') && (
          <Button size="sm" variant="secondary" onClick={() => setPanel(panel === 'sign' ? 'none' : 'sign')}>
            Il est signé
          </Button>
        )}
        {status === 'signed' && hasSnack && (
          <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => applyContractTerms(id), 'Facturation et commission mises à jour')}>
            Réappliquer à la facturation
          </Button>
        )}
        {can('terminated') && (
          <Button size="sm" variant="ghost" onClick={() => setPanel(panel === 'terminate' ? 'none' : 'terminate')}>
            Résilier
          </Button>
        )}
        {can('cancelled') && (
          <Button size="sm" variant="ghost" onClick={() => setPanel(panel === 'cancel' ? 'none' : 'cancel')}>
            Annuler ce contrat
          </Button>
        )}
        {status === 'draft' && (
          <Button size="sm" variant="ghost" onClick={() => setPanel(panel === 'delete' ? 'none' : 'delete')}>
            <Trash2 className="size-4" aria-hidden />
            Supprimer
          </Button>
        )}
      </div>

      {panel === 'sign' && (
        <div className="space-y-3 rounded-[10px] border border-line bg-bg p-3">
          <div className="max-w-52">
            <Field label="Signé le" htmlFor="signed-on">
              <Input id="signed-on" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
          {hasSnack && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={apply} onChange={(e) => setApply(e.target.checked)} />
              <span>Reporter l’abonnement, les échéances et la commission de ce contrat sur le restaurant</span>
            </label>
          )}
          <Button size="sm" loading={pending} onClick={() => run(() => changeContractStatus({ id, to: 'signed', date, apply: hasSnack && apply }), 'Contrat marqué signé')}>
            Confirmer la signature
          </Button>
        </div>
      )}

      {panel === 'terminate' && (
        <div className="space-y-3 rounded-[10px] border border-line bg-bg p-3">
          <div className="grid gap-3 sm:grid-cols-[13rem_1fr]">
            <Field label="Fin du contrat le" htmlFor="ended-on">
              <Input id="ended-on" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Motif" htmlFor="reason">
              <Input id="reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
          <p className="text-sm text-muted">La facturation et le site du restaurant ne sont pas coupés automatiquement.</p>
          <Button size="sm" variant="danger" loading={pending} onClick={() => run(() => changeContractStatus({ id, to: 'terminated', date, reason }), 'Contrat résilié')}>
            Confirmer la résiliation
          </Button>
        </div>
      )}

      {panel === 'cancel' && (
        <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-line bg-bg p-3 text-sm">
          <span>Ce contrat ne sera pas signé ? Il reste consultable, marqué « Annulé ».</span>
          <Button size="sm" variant="danger" loading={pending} onClick={() => run(() => changeContractStatus({ id, to: 'cancelled' }), 'Contrat annulé')}>
            Confirmer l’annulation
          </Button>
        </div>
      )}

      {panel === 'delete' && (
        <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-line bg-bg p-3 text-sm">
          <span>Supprimer définitivement ce brouillon ?</span>
          <Button size="sm" variant="danger" loading={pending} onClick={() => run(() => deleteContractDraft(id), 'Brouillon supprimé', () => router.push('/console/contracts'))}>
            Oui, supprimer
          </Button>
        </div>
      )}
    </div>
  );
}
