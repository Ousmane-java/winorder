import { connection } from 'next/server';
import { getSiteData } from '@/lib/data/site';
import { getServiceInfo } from '@/lib/data/service-info';

/** État du snack (ouvert / fermé / pause) et délai de retrait estimé, toujours à jour. */
export async function GET(_request: Request, ctx: RouteContext<'/api/service/[slug]'>) {
  await connection();
  const { slug } = await ctx.params;
  const data = await getSiteData(slug);
  if (!data) return Response.json({ error: 'not_found' }, { status: 404 });
  const info = await getServiceInfo(data.tenant);
  return Response.json(info, { headers: { 'Cache-Control': 'no-store' } });
}
