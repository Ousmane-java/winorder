import { connection } from 'next/server';
import { getOrderByToken } from '@/lib/data/orders';

/** Suivi d'une commande par le client (interrogé toutes les quelques secondes par la page de suivi). */
export async function GET(_request: Request, ctx: RouteContext<'/api/orders/[token]'>) {
  await connection();
  const { token } = await ctx.params;
  const order = await getOrderByToken(token);
  if (!order) return Response.json({ error: 'not_found' }, { status: 404 });
  return Response.json(order, { headers: { 'Cache-Control': 'no-store' } });
}
