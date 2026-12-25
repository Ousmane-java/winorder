import { connection } from 'next/server';
import { audit } from '@/lib/audit';
import { isCronAuthorized, parseCronTest } from '@/lib/email/cron-auth';
import { runEmailJobs } from '@/lib/email/jobs';

/**
 * À appeler chaque minute par le planificateur (voir vercel.json), avec `Authorization: Bearer <CRON_SECRET>` :
 *  - alertes en direct (écran de cuisine éteint, paiement bloqué, remboursement échoué), une par incident, avec rappels ;
 *  - e-mails programmés (résumé du soir, rappel du matin, fermetures exceptionnelles) ;
 *  - nouvelles tentatives des e-mails dont l'envoi a échoué.
 * Sûr à relancer ou à lancer deux fois en même temps : un même e-mail ne part jamais deux fois.
 * Mode test : `?dry=1` montre ce qui serait envoyé sans rien envoyer ni enregistrer.
 */
export async function GET(request: Request) {
  await connection();
  if (!isCronAuthorized(request.headers.get('authorization'))) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const test = parseCronTest(new URL(request.url));
  const report = await runEmailJobs({ now: test.now, dryRun: test.dryRun });
  const sent = report.outbox ? report.outbox.sent + report.outbox.logged : 0;
  // journal d’activité : seulement quand il s’est passé quelque chose (sinon 1 440 lignes par jour)
  if (!test.dryRun && (report.incidents.length > 0 || sent > 0)) {
    await audit({ action: 'email.cron', details: { incidents: report.incidents.length, scheduled: report.scheduled.length, delivered: sent } });
  }
  return Response.json({ ok: true, dryRun: test.dryRun, ...report });
}
