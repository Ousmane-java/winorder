import { connection } from 'next/server';
import { atLeast, getAccess } from '@/lib/auth';
import { loc } from '@/i18n/config';
import { csvCell, csvEuros, csvResponse } from '@/lib/csv';
import { parseFilters, searchAllOrders } from '@/lib/data/orders-admin';
import { formatClock } from '@/lib/service';
import { isCollected } from '@/lib/stats-report';

const STATUS: Record<string, string> = { awaiting_payment: 'À encaisser', preparing: 'En préparation', ready: 'Prête', completed: 'Remise', cancelled: 'Annulée', expired: 'Expirée' };
const PAYMENT: Record<string, string> = { unpaid: 'Non payée', paid: 'Payée', refunded: 'Remboursée' };

/**
 * Export CSV des commandes filtrées (réservé au gérant). Toutes les commandes, pas seulement les 1 000 premières.
 * La colonne « Encaissé (€) » vaut le total de la commande si elle est encaissée, 0 sinon ; la dernière ligne « Total »
 * donne la somme : c'est exactement le chiffre « encaissé » du Bilan du service pour la même période.
 */
export async function GET(request: Request, ctx: RouteContext<'/admin/[tenant]/orders/export'>) {
  await connection();
  const { tenant: slug } = await ctx.params;
  const access = await getAccess(slug);
  // le fichier des commandes (prénoms et téléphones des clients) ne se télécharge pas depuis le compte Winorder
  if (access?.role === 'operator') return new Response('Non autorisé', { status: 403 });
  if (!access || !atLeast(access.role, 'manager')) return new Response('Forbidden', { status: 403 });

  const url = new URL(request.url);
  const filters = parseFilters(Object.fromEntries(url.searchParams));
  const { rows, truncated } = await searchAllOrders(access.tenant, filters);
  if (truncated) return new Response('Trop de commandes pour un seul export : réduis la période.', { status: 413 });
  const tz = access.tenant.timezone;

  const header = ['Numéro', 'Date', 'Heure', 'Prénom', 'Téléphone', 'Mode', 'Paiement', 'Statut paiement', 'Statut', 'Articles', 'Code promo', 'Remise (€)', 'Total (€)', 'Encaissé (€)'];
  let collectedCents = 0;
  let discountCents = 0;
  let totalCents = 0;
  const lines = rows.map((o) => {
    const collected = isCollected(o) ? o.totalCents : 0;
    collectedCents += collected;
    discountCents += o.discountCents;
    totalCents += o.totalCents;
    return [
      o.number,
      o.businessDate,
      formatClock(new Date(o.createdAt), tz, 'fr'),
      o.customerName,
      o.customerPhone ?? '',
      o.diningMode === 'dine_in' ? 'Sur place' : 'À emporter',
      o.paymentMethod === 'online' ? 'En ligne' : 'Comptoir',
      PAYMENT[o.paymentStatus] ?? o.paymentStatus,
      STATUS[o.status] ?? o.status,
      o.items.map((i) => i.quantity + 'x ' + loc(i.name, 'fr')).join(' | '),
      o.promoCode ?? '',
      csvEuros(o.discountCents),
      csvEuros(o.totalCents),
      csvEuros(collected),
    ]
      .map(csvCell)
      .join(';');
  });
  const totalLine = ['Total', '', '', '', '', '', '', '', '', rows.length + ' commande' + (rows.length > 1 ? 's' : ''), '', csvEuros(discountCents), csvEuros(totalCents), csvEuros(collectedCents)].map(csvCell).join(';');
  return csvResponse([header.map(csvCell).join(';'), ...lines, totalLine].join('\r\n'), 'commandes-' + slug + '.csv');
}
