import 'server-only';

/**
 * Apple Pay et Google Pay avec Stripe.
 * - Google Pay : rien à enregistrer (il suffit d'un site en HTTPS).
 * - Apple Pay : le domaine (le nom de domaine du site, `monsnack.winorder.app` ou celui du snack) doit être enregistré chez Stripe
 *   sur le compte du snack ; sans cela, le bouton n'apparaît tout simplement pas : aucune erreur, mais moins de paiements.
 * Cette fonction dit si un domaine est prêt, pour l'afficher au gérant (Centre de connexion) ou à l'opérateur.
 */
export type WalletStatus =
  | 'ready' // Apple Pay est actif pour ce domaine
  | 'not_registered' // le domaine n'est pas enregistré (ou pas validé) chez Stripe
  | 'unknown'; // pas de clé Stripe sur ce serveur (développement) ou Stripe injoignable : on ne peut pas savoir

export async function walletStatusForDomain(domain: string, account: string): Promise<WalletStatus> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return 'unknown';
  const clean = domain.trim().toLowerCase();
  if (!/^[a-z0-9.-]{3,253}$/.test(clean)) return 'not_registered';
  try {
    const res = await fetch(`https://api.stripe.com/v1/payment_method_domains?domain_name=${encodeURIComponent(clean)}&limit=1`, {
      headers: { Authorization: `Bearer ${key}`, 'Stripe-Account': account },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!res.ok) return 'unknown';
    const body = (await res.json()) as { data?: { enabled?: boolean; apple_pay?: { status?: string } }[] };
    const entry = body.data?.[0];
    if (!entry || entry.enabled === false) return 'not_registered';
    return entry.apple_pay?.status === 'active' ? 'ready' : 'not_registered';
  } catch {
    return 'unknown';
  }
}
