'use client';

import { useState } from 'react';
import { Copy, Send } from 'lucide-react';
import { resendSnackManagerInvitation } from '@/app/actions/console-onboarding';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { useToast } from '@/components/admin/toast';

export type Invite = { email: string; link: string | null; existing: boolean };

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
          setInvite({ email: res.email, link: res.link, existing: res.existingAccount });
        }}
      >
        <Send className="size-4" aria-hidden />
        Nouveau lien d’invitation
      </Button>
      {invite && <InviteBox invite={invite} />}
    </div>
  );
}

export function InviteBox({ invite }: { invite: { email: string; link: string | null; existing: boolean } }) {
  const toast = useToast();
  if (invite.existing) return <p className="mt-4 rounded-card bg-ok-soft px-4 py-3 text-sm font-semibold text-ok">{invite.email} avait déjà un compte : il est rattaché à ce snack comme gérant, son mot de passe n’a pas changé.</p>;
  return (
    <div className="mt-4 space-y-2 rounded-card border border-line bg-bg p-4">
      <p className="text-sm font-bold">Lien d’invitation pour {invite.email}</p>
      <p className="text-sm text-muted">Valable 1 heure, utilisable une seule fois. L’envoi automatique par e-mail arrive : en attendant, transmets-le par un canal sûr (message privé, pas un groupe).</p>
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
              toast('Copie impossible : sélectionne le lien et copie-le à la main.', 'error');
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
