import { connection } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { parseAllFilters, searchAllOrders } from '@/lib/data/platform';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** Neutralise les cellules qui pourraient être lues comme des formules par un tableur (=, +, -, @). */
const cell = (v: unknown) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
};

export async function GET(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response('Non autorisé', { status: 401 });
  const { data: op } = await createSupabaseAdminClient().from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (!op) return new Response('Non autorisé', { status: 403 });

  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const { rows } = await searchAllOrders(parseAllFilters(sp), { limit: 5000, offset: 0 });
  const header = ['Snack', 'Date', 'N°', 'Client', 'Mode', 'Paiement', 'Paiement (état)', 'Statut', 'Total (€)', 'Heure'];
  const lines = rows.map((o) =>
    [o.tenantName, o.businessDate, o.number, o.customer, o.diningMode === 'dine_in' ? 'Sur place' : 'À emporter', o.method === 'online' ? 'En ligne' : 'Comptoir', o.paymentStatus, o.status, (o.totalCents / 100).toFixed(2).replace('.', ','), o.createdAt]
      .map(cell)
      .join(';'),
  );
  await audit({ actorId: user.id, actorEmail: user.email, action: 'orders.exported', details: { rows: rows.length } });
  return new Response('﻿' + [header.map(cell).join(';'), ...lines].join('\r\n'), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="commandes-winorder.csv"', 'Cache-Control': 'no-store' },
  });
}
