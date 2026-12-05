import 'server-only';

/**
 * Point d'entrée unique des messages envoyés lors de la création et de la vie d'un snack.
 * Pour l'instant : ÉCRITURE DANS LES JOURNAUX SEULEMENT. Le chantier « e-mails » remplacera le corps de ces fonctions
 * par un vrai envoi (même signature) : rien d'autre à changer ailleurs.
 *
 * Règle : un lien d'invitation est un secret à usage unique. Il n'est écrit dans les journaux qu'en développement.
 */

export type ManagerInvitation = {
  to: string;
  tenantName: string;
  tenantSlug: string;
  /** lien à usage unique pour choisir son mot de passe ; null si le compte existait déjà (rien à créer) */
  link: string | null;
  existingAccount: boolean;
  expiresInMinutes: number;
};

export type NotifyResult = { sent: boolean; channel: 'log' | 'email' };

export async function notifyManagerInvitation(n: ManagerInvitation): Promise<NotifyResult> {
  const showLink = process.env.NODE_ENV !== 'production';
  console.info(
    `[notify] invitation gérant · ${n.to} · ${n.tenantName} (/${n.tenantSlug}) · ${n.existingAccount ? 'compte existant rattaché' : `lien valable ${n.expiresInMinutes} min`}${showLink && n.link ? ` · ${n.link}` : ''}`,
  );
  return { sent: false, channel: 'log' };
}

export type TenantStateNotice = { tenantName: string; tenantSlug: string; from: string; to: string; managers: string[] };

/** Informe les gérants d'un changement d'état important (mise en ligne, pause, suspension). */
export async function notifyTenantStateChange(n: TenantStateNotice): Promise<NotifyResult> {
  console.info(`[notify] état · ${n.tenantName} (/${n.tenantSlug}) : ${n.from} → ${n.to} · ${n.managers.length} destinataire(s)`);
  return { sent: false, channel: 'log' };
}
