'use client';

import { useState } from 'react';
import { Copy, Send } from 'lucide-react';
import { resendSnackManagerInvitation } from '@/app/actions/console-onboarding';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { useToast } from '@/components/admin/toast';

export type Invite = { email: string; link: string | null; existing: boolean; emailed: boolean };

/** Sur la fiche d'un snack : le lien ne dure qu'une heure, l'opérateur doit pouvoir en refaire un après la création. */
export function ResendInvite({ slug }: { slug: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState<Invite | null>(null);
  return (
    <div>
      <Button
        size="sm"
        variant="secondary"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          const res = await resendSnackManagerInvitation(slug);
          setBusy(false);
          if (!res.ok) return toast(res.error, 'error');
          setInvite({ email: res.email, link: res.link, existing: res.existingAccount, emailed: res.emailed });
        }}
      >
        <Send className="size-4" aria-hidden />
        Nouveau lien d’invitation
      </Button>
      {invite && <InviteBox invite={invite} />}
    </div>
  );
}

export function InviteBox({ invite }: { invite: Invite }) {
  const toast = useToast();
  if (invite.existing) return <p className="mt-4 rounded-card bg-ok-soft px-4 py-3 text-sm font-semibold text-ok">{invite.email} avait déjà un compte : il est rattaché à ce restaurant comme gérant, son mot de passe n’a pas changé.{invite.emailed ? ' Un e-mail vient de l’en informer.' : ' Aucun e-mail n’est parti : prévenez cette personne.'}</p>;
  return (
    <div className="mt-4 space-y-2 rounded-card border border-line bg-bg p-4">
      {invite.emailed ? (
        <p role="status" className="text-sm font-bold text-ok">Invitation envoyée par e-mail à {invite.email}.</p>
      ) : (
        <p role="status" className="text-sm font-bold text-warn">L’e-mail n’est pas parti : transmettez ce lien à {invite.email}.</p>
      )}
      <p className="text-sm text-muted">{invite.emailed ? 'En secours, voici le même lien. ' : ''}Valable 1 heure, utilisable une seule fois. Canal sûr uniquement (message privé, pas un groupe).</p>
      <div className="flex gap-2">
        <Input readOnly aria-label="Lien d’invitation" value={invite.link ?? ''} onFocus={(e) => e.currentTarget.select()} />
        <Button
          variant="secondary"
          onClick={async () => {
            if (!invite.link) return;
            try {
              await navigator.clipboard.writeText(invite.link);
              toast('Lien copié');
            } catch {
              toast('Copie impossible : sélectionnez le lien et copiez-le à la main.', 'error');
            }
          }}
        >
          <Copy className="size-4" aria-hidden />
          Copier
        </Button>
      </div>
    </div>
  );
}
