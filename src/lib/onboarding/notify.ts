import 'server-only';
import { siteUrl } from '@/lib/email/config';
import { sendSecretEmail } from '@/lib/email/outbox';

/**
 * Point d'entrée unique des messages envoyés lors de la création et de la vie d'un snack.
 * L'invitation du gérant part par e-mail ; les changements d'état sont seulement notés dans les journaux.
 *
 * Règle : un lien d'invitation est un secret à usage unique. Il n'est jamais enregistré, et n'est écrit dans le terminal qu'en développement.
 */

export type ManagerInvitation = {
  to: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  /** lien à usage unique pour choisir son mot de passe ; null si le compte existait déjà (rien à créer) */
  link: string | null;
  existingAccount: boolean;
  expiresInMinutes: number;
};

export type NotifyResult = { sent: boolean; channel: 'log' | 'email' };

/** Envoie l'invitation au gérant. Ne fait jamais échouer la création : l'opérateur garde le lien à copier. */
export async function notifyManagerInvitation(n: ManagerInvitation): Promise<NotifyResult> {
  const data = { email: n.to, link: n.link, loginUrl: `${siteUrl()}/login`, expiresInMinutes: n.expiresInMinutes };
  let status: string = 'failed';
  try {
    status = await sendSecretEmail({ kind: 'manager_invite', to: n.to, tenantId: n.tenantId, data, stored: { ...data, link: n.link ? `${siteUrl()}/auth/confirm?lien-non-enregistre` : null } });
  } catch (e) {
    console.error('email manager_invite', e instanceof Error ? e.message : e);
  }
  // en développement seulement : le lien reste lisible dans le terminal quand rien n'est envoyé
  if (status === 'logged' && n.link && process.env.NODE_ENV !== 'production') console.info(`[notify] invitation gérant (/${n.tenantSlug}) · ${n.link}`);
  return { sent: status === 'sent', channel: status === 'sent' ? 'email' : 'log' };
}

export type TenantStateNotice = { tenantName: string; tenantSlug: string; from: string; to: string; managers: string[] };

/** Informe les gérants d'un changement d'état important (mise en ligne, pause, suspension). */
export async function notifyTenantStateChange(n: TenantStateNotice): Promise<NotifyResult> {
  console.info(`[notify] état · ${n.tenantName} (/${n.tenantSlug}) : ${n.from} → ${n.to} · ${n.managers.length} destinataire(s)`);
  return { sent: false, channel: 'log' };
}
