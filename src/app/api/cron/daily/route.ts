import { timingSafeEqual } from 'node:crypto';
import { connection } from 'next/server';
import { runDailyMaintenance } from '@/lib/ops/daily';

/** Appelé une fois par jour par le planificateur (Vercel Cron) avec `Authorization: Bearer <CRON_SECRET>`. */
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const given = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const ok = Boolean(secret) && given.length === secret!.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret!));
  if (!ok) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const result = await runDailyMaintenance({ by: 'planificateur' });
  return Response.json({ ok: true, ...result });
}
