import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (v: string) => createHash('sha256').update(v).digest();

/**
 * Le planificateur s'identifie avec « Authorization: Bearer <CRON_SECRET> ».
 * Comparaison à temps constant (sur des empreintes de même longueur : la longueur du secret ne fuit pas) ;
 * refusé si le secret n'est pas configuré.
 */
export function isCronAuthorized(authorizationHeader: string | null | undefined, secret: string | undefined = process.env.CRON_SECRET): boolean {
  if (!secret || secret.length < 8) return false;
  const given = (authorizationHeader ?? '').replace(/^Bearer\s+/i, '');
  return timingSafeEqual(digest(given), digest(secret));
}

/** Mode test : `?dry=1` (rien n'est envoyé ni enregistré) ; `?now=<date ISO>` simule l'heure, jamais en production. */
export function parseCronTest(url: URL, env: Record<string, string | undefined> = process.env): { dryRun: boolean; now: Date | undefined } {
  const dryRun = url.searchParams.get('dry') === '1';
  const raw = url.searchParams.get('now');
  const allowNow = env.NODE_ENV !== 'production' || env.EMAIL_CRON_ALLOW_NOW === '1';
  const parsed = raw && allowNow ? new Date(raw) : null;
  return { dryRun, now: parsed && !Number.isNaN(parsed.getTime()) ? parsed : undefined };
}
