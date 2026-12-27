'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, CircleAlert, ExternalLink, RefreshCw, TestTube2 } from 'lucide-react';
import { createStripeOnboarding, refreshStripeStatus, saveStripeAccount } from '@/app/actions/admin/payments';
import type { PaymentsMode } from '@/lib/payments/config';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Card } from './ui';
import { useToast } from './toast';

type Props = {
  slug: string;
  mode: PaymentsMode;
  isOperator: boolean;
  stripe: { accountId: string; chargesEnabled: boolean; feeBps: number; feeFixedCents: number };
};

export function PaymentsCard({ slug, mode, isOperator, stripe }: Props) {
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [accountId, setAccountId] = useState(stripe.accountId);
  const [fee, setFee] = useState(String(stripe.feeBps / 100).replace('.', ','));
  const [fixed, setFixed] = useState((stripe.feeFixedCents / 100).toFixed(2).replace('.', ','));
  const run = (fn: () => Promise<void>) => start(fn);

  const save = () =>
    run(async () => {
      const feePercent = Number(fee.replace(',', '.') || 0);
      const feeFixed = Number(fixed.replace(',', '.') || 0);
      if (!Number.isFinite(feePercent) || !Number.isFinite(feeFixed)) return toast('Commission invalide.', 'error');
      const res = await saveStripeAccount(slug, { accountId, feePercent, feeFixed });
      if (!res.ok) return toast(res.error, 'error');
      toast(res.accountChanged ? 'Compte enregistré — touche « Actualiser l’état » puis réactive le paiement en ligne' : 'Commission enregistrée', 'ok');
      router.refresh();
    });

  // Winorder : la commission se règle même quand le serveur n'est pas encore branché à Stripe.
  const feeFields = (
    <>
      <Field label="Commission fixe (€)" hint="Par commande en ligne">
        <Input inputMode="decimal" value={fixed} onChange={(e) => setFixed(e.target.value)} className="w-28" />
      </Field>
      <Field label="Commission (%)" hint="En plus, 0 si aucune">
        <Input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} className="w-28" />
      </Field>
    </>
  );
  const feeOnly = isOperator && (
    <div className="mt-4 space-y-4 border-t border-line pt-4">
      <div className="flex flex-wrap gap-4">{feeFields}</div>
      <Button variant="secondary" loading={pending} onClick={save}>Enregistrer la commission</Button>
    </div>
  );

  if (mode === 'demo') {
    return (
      <Card title="Paiements" description="Carte, Apple Pay et Google Pay.">
        <p className="flex items-start gap-2.5 rounded-[10px] bg-warn-soft px-3.5 py-3 text-sm text-warn">
          <TestTube2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Ce serveur est en <strong>mode démonstration</strong> : le paiement en ligne utilise une fausse carte (4242 4242 4242 4242), aucun
            vrai débit. Pour encaisser pour de vrai, ajoute les clés Stripe (voir <code>.env.example</code>).
          </span>
        </p>
        {feeOnly}
      </Card>
    );
  }

  if (mode === 'off') {
    return (
      <Card title="Paiements" description="Carte, Apple Pay et Google Pay.">
        <p className="flex items-start gap-2.5 rounded-[10px] bg-bg px-3.5 py-3 text-sm text-muted">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Le paiement en ligne n’est pas configuré sur ce serveur : les clients paient au comptoir. L’opérateur doit renseigner les clés
          Stripe (<code>STRIPE_SECRET_KEY</code>, <code>NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY</code>, <code>STRIPE_WEBHOOK_SECRET</code>).
        </p>
        {feeOnly}
      </Card>
    );
  }

  return (
    <Card title="Paiements" description="Carte, Apple Pay et Google Pay, versés directement sur le compte bancaire du snack.">
      <div className="space-y-5">
        <p
          className={`flex items-start gap-2.5 rounded-[10px] px-3.5 py-3 text-sm font-semibold ${stripe.chargesEnabled ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}`}
        >
          {stripe.chargesEnabled ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
          {stripe.chargesEnabled
            ? 'Le compte Stripe est prêt : ce snack peut encaisser en ligne.'
            : stripe.accountId
              ? 'Le compte Stripe existe mais n’est pas encore prêt à encaisser (informations ou pièce d’identité manquantes).'
              : 'Aucun compte Stripe n’est associé à ce snack pour le moment.'}
        </p>
        <p className="text-sm text-muted">
          Le snack est le vendeur : l’argent va directement sur son compte Stripe, et les frais de carte et les litiges sont à sa charge. Pour
          rembourser une commande, annule-la dans Winorder (pas depuis Stripe), sinon elle reste affichée comme payée.
        </p>

        {isOperator ? (
          <>
            <div className="flex flex-wrap gap-3">
              <Button
                variant="primary"
                loading={pending}
                onClick={() =>
                  run(async () => {
                    const res = await createStripeOnboarding(slug);
                    if (!res.ok) return toast(res.error, 'error');
                    window.location.href = res.url;
                  })
                }
              >
                <ExternalLink className="size-4" aria-hidden />
                {stripe.accountId ? 'Reprendre la configuration Stripe' : 'Créer le compte Stripe du snack'}
              </Button>
              <Button
                variant="secondary"
                loading={pending}
                disabled={!stripe.accountId}
                onClick={() =>
                  run(async () => {
                    const res = await refreshStripeStatus(slug);
                    if (!res.ok) return toast(res.error, 'error');
                    toast(res.chargesEnabled ? 'Compte prêt à encaisser' : 'Pas encore prêt : Stripe attend des informations');
                    router.refresh();
                  })
                }
              >
                <RefreshCw className="size-4" aria-hidden />
                Actualiser l’état
              </Button>
            </div>
            <div className="grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Identifiant du compte Stripe" hint="acct_… (créé automatiquement par le bouton ci-dessus)">
                  <Input value={accountId} onChange={(e) => setAccountId(e.target.value.trim())} placeholder="acct_…" />
                </Field>
              </div>
              {feeFields}
            </div>
            <Button variant="secondary" loading={pending} onClick={save}>Enregistrer la commission et le compte</Button>
          </>
        ) : (
          <p className="text-sm text-muted">La configuration du compte Stripe est gérée par l’opérateur. Contacte-le si le paiement en ligne doit être activé.</p>
        )}
      </div>
    </Card>
  );
}
