import { connection } from 'next/server';
import { atLeast, getAccess } from '@/lib/auth';
import { daysCsv, monthsCsv } from '@/lib/bilan-csv';
import { csvResponse } from '@/lib/csv';
import { loadOrdersBetween } from '@/lib/data/service-report';
import { buildReport, resolvePeriod } from '@/lib/stats-report';
import { localParts } from '@/lib/service';

/**
 * Export pour le comptable (réservé au gérant).
 * - même période que la page : `?p=today|yesterday|month`, `?date=AAAA-MM-JJ` ou `?month=AAAA-MM` → une ligne par jour ;
 * - `?year=AAAA` → une ligne par mois.
 * Séparateur « ; », virgule décimale, UTF-8 avec BOM : s'ouvre directement dans Excel en France.
 * Les totaux sont ceux du Bilan et de la liste des commandes (même définition de « encaissé »).
 */
export async function GET(request: Request, ctx: RouteContext<'/admin/[tenant]/service-report/export'>) {
  await connection();
  const { tenant: slug } = await ctx.params;
  const access = await getAccess(slug);
  // les chiffres d'un snack ne sortent jamais vers l'opérateur depuis son espace
  if (access?.role === 'operator') return new Response('Non autorisé', { status: 403 });
  if (!access || !atLeast(access.role, 'manager')) return new Response('Forbidden', { status: 403 });

  const tz = access.tenant.timezone;
  const today = localParts(new Date(), tz).ymd;
  const sp = new URL(request.url).searchParams;

  const yearParam = sp.get('year');
  if (yearParam !== null) {
    const year = Number(yearParam);
    if (!/^\d{4}$/.test(yearParam) || year > Number(today.slice(0, 4)) || year < 2020) return new Response('Année invalide', { status: 400 });
    const from = `${year}-01-01`;
    const to = `${year}-12-31`;
    const orders = await loadOrdersBetween(access.tenant.id, from, to, false);
    return csvResponse(monthsCsv(buildReport(orders, { timeZone: tz, from, to }), year, today), `bilan-${slug}-${year}.csv`);
  }

  const { period } = resolvePeriod({ p: sp.get('p'), date: sp.get('date'), month: sp.get('month') }, today);
  const orders = await loadOrdersBetween(access.tenant.id, period.from, period.to, false);
  const name = period.kind === 'month' ? period.from.slice(0, 7) : period.from;
  return csvResponse(daysCsv(buildReport(orders, { timeZone: tz, from: period.from, to: period.to }), today), `bilan-${slug}-${name}.csv`);
}
