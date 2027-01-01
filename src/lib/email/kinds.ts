/** Les types d'e-mails automatiques destinés aux gérants et à l'équipe (jamais aux clients, jamais de marketing). */
export type EmailKind =
  | 'team_invite'
  | 'manager_invite'
  | 'password_reset_notice'
  | 'test'
  | 'screen_offline'
  | 'screen_offline_platform'
  | 'payment_blocked'
  | 'refund_failed'
  | 'daily_digest'
  | 'morning_ruptures'
  | 'closure_reminder'
  | 'weekly_report'
  | 'monthly_invoice'
  | 'support_reply';

export type KindGroup = 'account' | 'alert' | 'report';

export type KindInfo = {
  kind: EmailKind;
  group: KindGroup;
  /** e-mail de compte / sécurité : jamais désactivable */
  mandatory: boolean;
  /** coché par défaut si le membre n'a rien choisi */
  defaultEnabled: boolean;
  /** pas encore envoyé automatiquement : structure prête, caché des réglages */
  future: boolean;
  label: string;
  description: string;
};

export const KINDS: Record<EmailKind, KindInfo> = {
  team_invite: { kind: 'team_invite', group: 'account', mandatory: true, defaultEnabled: true, future: false, label: 'Invitation et bienvenue', description: 'Quand un compte est créé pour vous sur un restaurant.' },
  manager_invite: { kind: 'manager_invite', group: 'account', mandatory: true, defaultEnabled: true, future: false, label: 'Invitation du gérant', description: 'Le lien pour choisir son mot de passe quand un restaurant est créé.' },
  password_reset_notice: { kind: 'password_reset_notice', group: 'account', mandatory: true, defaultEnabled: true, future: false, label: 'Mot de passe réinitialisé', description: 'Quand votre gérant réinitialise votre mot de passe.' },
  test: { kind: 'test', group: 'account', mandatory: true, defaultEnabled: true, future: false, label: 'E-mail de test', description: 'Envoyé à votre demande pour vérifier la réception.' },
  screen_offline: { kind: 'screen_offline', group: 'alert', mandatory: false, defaultEnabled: true, future: false, label: 'Écran de cuisine éteint pendant le service', description: 'Le restaurant est ouvert mais aucun écran de service n’est connecté : les commandes arriveraient dans le vide.' },
  screen_offline_platform: { kind: 'screen_offline_platform', group: 'alert', mandatory: true, defaultEnabled: true, future: false, label: 'Écran coupé chez un restaurant (opérateur)', description: 'Envoyé à l’équipe Winorder quand l’écran de service d’un restaurant ouvert ne répond plus.' },
  payment_blocked: { kind: 'payment_blocked', group: 'alert', mandatory: false, defaultEnabled: true, future: false, label: 'Paiement en ligne bloqué', description: 'Le compte Stripe est incomplet ou désactivé : les clients ne peuvent plus payer en ligne.' },
  refund_failed: { kind: 'refund_failed', group: 'alert', mandatory: false, defaultEnabled: true, future: false, label: 'Remboursement échoué', description: 'Un client n’a peut-être pas été remboursé.' },
  daily_digest: { kind: 'daily_digest', group: 'report', mandatory: false, defaultEnabled: true, future: false, label: 'Résumé du soir', description: 'Commandes, encaissé, produits les plus vendus et ruptures, envoyé après la fermeture.' },
  morning_ruptures: { kind: 'morning_ruptures', group: 'report', mandatory: false, defaultEnabled: true, future: false, label: 'Rappel du matin : produits en rupture', description: 'Pour ne pas oublier de les remettre en vente (au plus une fois tous les 3 jours si rien ne change).' },
  closure_reminder: { kind: 'closure_reminder', group: 'report', mandatory: false, defaultEnabled: true, future: false, label: 'Fermeture exceptionnelle', description: 'La veille du début et de la fin d’une fermeture exceptionnelle.' },
  weekly_report: { kind: 'weekly_report', group: 'report', mandatory: false, defaultEnabled: false, future: true, label: 'Rapport hebdomadaire', description: 'Bientôt.' },
  monthly_invoice: { kind: 'monthly_invoice', group: 'report', mandatory: false, defaultEnabled: true, future: true, label: 'Facture mensuelle', description: 'Bientôt.' },
  support_reply: { kind: 'support_reply', group: 'alert', mandatory: false, defaultEnabled: true, future: true, label: 'Réponse du support', description: 'Bientôt.' },
};

export const isKind = (v: unknown): v is EmailKind => typeof v === 'string' && Object.hasOwn(KINDS, v);

/** Les e-mails dont le membre peut choisir la réception (ni compte, ni « à venir »). */
export const OPTIONAL_KINDS: EmailKind[] = (Object.values(KINDS) as KindInfo[]).filter((k) => !k.mandatory && !k.future).map((k) => k.kind);

/** Réglage effectif : un e-mail obligatoire est toujours reçu ; sinon le choix du membre, sinon la valeur par défaut. */
export function isEnabled(kind: EmailKind, chosen?: boolean | undefined): boolean {
  const info = KINDS[kind];
  if (info.mandatory) return true;
  return chosen ?? info.defaultEnabled;
}
