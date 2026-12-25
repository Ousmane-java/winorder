import 'server-only';
import { siteUrl } from './config';
import { enqueueEmail, tenantMail, type Deps, type EnqueueResult } from './outbox';
import { managersWanting, platformOperators } from './recipients';
import type { EmailData } from './templates';
import type { EmailKind } from './kinds';

/**
 * Fonctions à appeler depuis le reste de l'application. Aucune ne fait JAMAIS échouer l'action qui les appelle :
 * en cas de problème, l'erreur est notée dans les journaux du serveur et l'action continue.
 */
async function safely<T>(label: string, run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run();
  } catch (e) {
    console.error(`email ${label}`, e instanceof Error ? e.message : e);
    return fallback;
  }
}

const hourBucket = (d = new Date()) => d.toISOString().slice(0, 13);

/** Compte créé pour un membre (équipe ou gérant) : invitation / bienvenue. Aucun mot de passe n'est jamais mis dans l'e-mail. */
export async function notifyTeamInvite(args: { tenantId: string; to: string; role: 'manager' | 'staff'; invitedBy?: string | null }, deps?: Deps): Promise<EnqueueResult | null> {
  return safely('invite', async () => {
    const tm = await tenantMail(args.tenantId);
    return enqueueEmail(
      {
        kind: 'team_invite',
        to: args.to,
        tenantId: args.tenantId,
        data: { role: args.role, email: args.to, loginUrl: `${siteUrl()}/login`, invitedBy: args.invitedBy ?? null },
        // un double clic ne double pas l'e-mail
        dedupeKey: `invite:${args.tenantId}:${args.to}:${hourBucket(deps?.now)}`,
        locale: tm?.locale,
      },
      deps,
    );
  }, null);
}

/** Le gérant a réinitialisé le mot de passe d'un membre : on le prévient (sans le mot de passe). */
export async function notifyPasswordResetNotice(args: { tenantId: string; to: string; byName?: string | null }, deps?: Deps): Promise<EnqueueResult | null> {
  return safely('password_reset_notice', async () =>
    enqueueEmail(
      { kind: 'password_reset_notice', to: args.to, tenantId: args.tenantId, data: { loginUrl: `${siteUrl()}/login`, byName: args.byName ?? null }, dedupeKey: `pwreset:${args.tenantId}:${args.to}:${hourBucket(deps?.now)}` },
      deps,
    ),
  null);
}

export type ManagerNotification<K extends EmailKind> = {
  tenantId: string;
  kind: K;
  data: EmailData[K];
  /** clé de déduplication, calculée pour chaque destinataire (l'incident, le jour…) */
  dedupe: (recipient: { userId: string; email: string }) => string;
};

/** Envoie à chaque gérant qui n'a pas désactivé ce type d'e-mail. Renvoie le nombre d'e-mails mis en file. */
export async function notifyManagers<K extends EmailKind>(n: ManagerNotification<K>, deps?: Deps): Promise<{ queued: number; skipped: number }> {
  return safely('managers', async () => {
    const recipients = await managersWanting(n.tenantId, n.kind);
    let queued = 0;
    let skipped = 0;
    for (const r of recipients) {
      const res = await enqueueEmail({ kind: n.kind, to: r.email, tenantId: n.tenantId, data: n.data, dedupeKey: n.dedupe(r) }, deps);
      if (res.ok) queued++;
      else skipped++;
    }
    return { queued, skipped };
  }, { queued: 0, skipped: 0 });
}

/** Envoie à chaque opérateur Winorder. */
export async function notifyOperators<K extends EmailKind>(n: ManagerNotification<K>, deps?: Deps): Promise<{ queued: number }> {
  return safely('operators', async () => {
    let queued = 0;
    for (const r of await platformOperators()) {
      const res = await enqueueEmail({ kind: n.kind, to: r.email, tenantId: n.tenantId, data: n.data, dedupeKey: n.dedupe(r), locale: 'fr' }, deps);
      if (res.ok) queued++;
    }
    return { queued };
  }, { queued: 0 });
}

/** Le compte Stripe d'un snack ne peut plus encaisser (appelé par le webhook Stripe) : prévient les gérants tout de suite. */
export async function notifyPaymentBlocked(tenantId: string, reason: 'account_incomplete' | 'account_disabled', eventKey: string, deps?: Deps) {
  const tm = await safely('tenant', () => tenantMail(tenantId), null);
  if (!tm || tm.isDemo) return { queued: 0, skipped: 0 };
  return notifyManagers(
    {
      tenantId,
      kind: 'payment_blocked',
      data: { reason, settingsUrl: `${siteUrl()}/admin/${tm.slug}/settings` },
      dedupe: (r) => `payblock:${tenantId}:${r.userId}:${eventKey}`.slice(0, 200),
    },
    deps,
  );
}
