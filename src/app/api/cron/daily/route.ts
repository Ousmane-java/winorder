import { connection } from 'next/server';
import { isCronAuthorized } from '@/lib/email/cron-auth';
import { runEmailMaintenance } from '@/lib/email/jobs';
import { runDailyMaintenance } from '@/lib/ops/daily';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** Appelé une fois par jour par le planificateur (Vercel Cron) avec `Authorization: Bearer <CRON_SECRET>`. */
export async function GET(request: Request) {
  await connection();
  // comparaison à temps constant ; refusé si CRON_SECRET n'est pas configuré
  if (!isCronAuthorized(request.headers.get('authorization'))) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const result = await runDailyMaintenance({ by: 'planificateur' });
  // entretien du journal d'e-mails (conservation limitée : il contient des adresses)
  const emails = await runEmailMaintenance();
  // ménage de sécurité : compteurs de limitation périmés et conservation du journal d'audit
  const { data: security, error: securityError } = await createSupabaseAdminClient().rpc('security_housekeeping');
  return Response.json({ ok: true, ...result, emails, security: securityError ? { error: true } : security });
}
