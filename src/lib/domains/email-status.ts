import 'server-only';
import { emailMode, resendConfig, type EmailMode, type ResendConfig } from '@/lib/email/config';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/**
 * État des e-mails automatiques d'UN snack, pour le Centre de connexion. Lit la configuration réelle du système d'e-mails
 * (src/lib/email) : mode d'envoi, clé et adresse d'expédition, adresse de contact du snack, échecs récents.
 * Ne lève jamais d'erreur : en cas de doute, la ligne passe à « à vérifier » plutôt que de faire tomber la page.
 */
export type EmailStatus = {
  state: 'ready' | 'partial' | 'not_configured';
  summary: string;
  next: string | null;
};

/** Ce dont la fonction a besoin (injectable dans les tests). */
export type EmailStatusDeps = {
  mode?: EmailMode;
  sender?: ResendConfig | null;
  /** adresse de réponse du snack, nombre d'e-mails en échec sur 30 jours */
  readTenant?: (tenantId: string) => Promise<{ contactEmail: string | null; failed30d: number }>;
};

async function readTenant(tenantId: string): Promise<{ contactEmail: string | null; failed30d: number }> {
  const admin = createSupabaseAdminClient();
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const [settings, failed] = await Promise.all([
    admin.from('tenant_notification_settings').select('contact_email').eq('tenant_id', tenantId).maybeSingle(),
    admin.from('email_outbox').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).in('status', ['failed', 'bounced', 'complained']).gte('created_at', since),
  ]);
  return { contactEmail: settings.data?.contact_email ?? null, failed30d: failed.count ?? 0 };
}

export async function getEmailStatus(tenantId: string, deps: EmailStatusDeps = {}): Promise<EmailStatus> {
  const mode = deps.mode ?? emailMode();
  const sender = deps.sender === undefined ? resendConfig() : deps.sender;

  let contactEmail: string | null = null;
  let failed30d = 0;
  try {
    ({ contactEmail, failed30d } = await (deps.readTenant ?? readTenant)(tenantId));
  } catch {
    return { state: 'partial', summary: 'L’état des e-mails n’a pas pu être relu pour le moment.', next: 'Réessaie dans un instant.' };
  }

  if (mode === 'log') {
    return {
      state: 'not_configured',
      summary: 'Les e-mails sont en mode « journal » : ils sont enregistrés mais pas envoyés (serveur de démonstration ou de développement).',
      next: 'Winorder doit brancher le service d’envoi (Resend) pour que les invitations et les alertes arrivent vraiment.',
    };
  }
  if (!sender) {
    return {
      state: 'partial',
      summary: 'L’envoi d’e-mails est activé, mais la clé ou l’adresse d’expédition du serveur est incomplète.',
      next: 'Winorder termine la mise en place (clé Resend et adresse d’expédition) : rien à faire de ton côté.',
    };
  }
  if (failed30d > 0) {
    return {
      state: 'partial',
      summary: `${failed30d} e-mail${failed30d > 1 ? 's' : ''} n’${failed30d > 1 ? 'ont' : 'a'} pas pu être livré${failed30d > 1 ? 's' : ''} ces 30 derniers jours.`,
      next: 'Vérifie les adresses de ton équipe (comptes et adresse de contact). En cas de doute, écris au support.',
    };
  }
  if (!contactEmail) {
    return {
      state: 'partial',
      summary: 'Les e-mails automatiques sont actifs, mais aucune adresse de contact n’est indiquée pour les réponses de tes clients et de ton équipe.',
      next: 'Indique ton adresse de contact (par exemple contact@monsnack.fr) dans tes réglages d’e-mails.',
    };
  }
  return {
    state: 'ready',
    summary: 'Les e-mails automatiques sont actifs : invitations d’équipe, mots de passe, alertes de service et résumés.',
    next: 'Tu choisis ceux que tu veux recevoir dans tes réglages.',
  };
}
