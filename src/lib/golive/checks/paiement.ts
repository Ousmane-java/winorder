import type { GoLiveCheck } from '../types';

export const paiementCheck: GoLiveCheck = {
  key: 'payments',
  label: 'Paiement en ligne',
  level: 'blocking',
  group: 'paiement',
  run: ({ tenant, payments, paymentsMode }) => {
    if (!tenant.pay_online_enabled) return { ok: true, detail: 'Non proposé (paiement au comptoir seulement).' };
    if (paymentsMode === 'off') return { ok: false, detail: 'Le paiement en ligne est activé mais n’est pas configuré sur ce serveur.', href: `/admin/${tenant.slug}/settings` };
    if (paymentsMode === 'demo') return { ok: true, detail: 'Mode démonstration (fausse carte, aucun vrai débit).' };
    const ok = Boolean(payments?.chargesEnabled && payments.stripeAccountId);
    return {
      ok,
      detail: ok ? 'Compte Stripe prêt à encaisser.' : 'Le paiement en ligne est activé mais le compte Stripe du restaurant n’est pas prêt.',
      href: ok ? undefined : `/admin/${tenant.slug}/settings`,
    };
  },
};
