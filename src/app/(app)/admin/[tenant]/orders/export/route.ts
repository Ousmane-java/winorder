import { connection } from 'next/server';
import { atLeast, getAccess } from '@/lib/auth';
import { loc } from '@/i18n/config';
import { parseFilters, searchOrders } from '@/lib/data/orders-admin';
import { formatClock } from '@/lib/service';

/** Entoure de guillemets et neutralise l'injection de formules (=, +, -, @) à l'ouverture dans un tableur. */
const cell = (v: string | number) => {
  const s = String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return '"' + safe.replace(/"/g, '""') + '"';
};

/** Export CSV des commandes filtrées (réservé au gérant et à l'opérateur). */
export async function GET(request: Request, ctx: RouteContext<'/admin/[tenant]/orders/export'>) {
  await connection();
  const { tenant: slug } = await ctx.params;
  const access = await getAccess(slug);
  // les chiffres et commandes d'un snack ne sortent jamais vers l'opérateur depuis son espace : il a ses propres exports dans la console
  if (access?.role === 'operator') return new Response('Non autorisé', { status: 403 });
  if (!access || !atLeast(access.role, 'manager')) return new Response('Forbidden', { status: 403 });

  const url = new URL(request.url);
  const filters = parseFilters(Object.fromEntries(url.searchParams));
  const { rows } = await searchOrders(access.tenant, filters, { limit: 5000, offset: 0 });
  const tz = access.tenant.timezone;

  const header = ['Numéro', 'Date', 'Heure', 'Prénom', 'Mode', 'Paiement', 'Statut paiement', 'Statut', 'Articles', 'Code promo', 'Remise (€)', 'Total (€)'];
  const lines = rows.map((o) =>
    [
      o.number,
      o.businessDate,
      formatClock(new Date(o.createdAt), tz, 'fr'),
      o.customerName,
      o.diningMode === 'dine_in' ? 'Sur place' : 'À emporter',
      o.paymentMethod === 'online' ? 'En ligne' : 'Comptoir',
      o.paymentStatus,
      o.status,
      o.items.map((i) => i.quantity + 'x ' + loc(i.name, 'fr')).join(' | '),
      o.promoCode ?? '',
      (o.discountCents / 100).toFixed(2).replace('.', ','),
      (o.totalCents / 100).toFixed(2).replace('.', ','),
    ]
      .map(cell)
      .join(';'),
  );
  const csv = '﻿' + [header.map(cell).join(';'), ...lines].join('\r\n');
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="commandes-' + slug + '.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
