import { connection } from 'next/server';
import { atLeast, getAccess } from '@/lib/auth';
import { loadStats } from '@/lib/data/stats';

/** Export CSV du récapitulatif journalier (réservé au gérant et à l'opérateur). */
export async function GET(request: Request, ctx: RouteContext<'/admin/[tenant]/reports/export'>) {
  await connection();
  const { tenant: slug } = await ctx.params;
  const access = await getAccess(slug);
  // les chiffres et commandes d'un snack ne sortent jamais vers l'opérateur depuis son espace : il a ses propres exports dans la console
  if (access?.role === 'operator') return new Response('Non autorisé', { status: 403 });
  if (!access || !atLeast(access.role, 'manager')) return new Response('Forbidden', { status: 403 });

  const requested = Number(new URL(request.url).searchParams.get('days'));
  const days = [7, 30, 90].includes(requested) ? requested : 30;
  const stats = await loadStats(access.tenant.id, access.tenant.timezone, days);

  const euros = (c: number) => (c / 100).toFixed(2).replace('.', ',');
  const lines = [
    'Date;Commandes;Chiffre d’affaires (€);Panier moyen (€)',
    ...stats.days.map((d) => [d.date, d.orders, euros(d.revenue), d.orders ? euros(Math.round(d.revenue / d.orders)) : '0,00'].join(';')),
    ['Total', stats.totals.orders, euros(stats.totals.revenue), euros(stats.totals.average)].join(';'),
  ];
  return new Response('﻿' + lines.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="rapport-' + slug + '-' + days + 'j.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
