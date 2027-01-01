import { connection } from 'next/server';
import { getOperatorForRoute } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { BUCKET, confirmSignedUpload, getContract, prepareSignedUpload } from '@/lib/contracts/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** L'exemplaire signé renvoyé par le snack : dépôt et téléchargement, opérateur uniquement. */

export async function GET(_req: Request, ctx: RouteContext<'/console/contracts/[id]/signed'>) {
  await connection();
  const user = await getOperatorForRoute();
  if (!user) return new Response('Non autorisé', { status: 403 });
  const { id } = await ctx.params;
  const db = createSupabaseAdminClient();
  const contract = await getContract(db, id);
  if (!contract?.signedFile) return new Response('Introuvable', { status: 404 });
  const ext = contract.signedFile.split('.').pop()!;
  // lien privé valable une minute : le fichier vient directement du stockage (l'hébergeur limite la taille des réponses)
  const link = await db.storage.from(BUCKET).createSignedUrl(contract.signedFile, 60, { download: `Contrat-${contract.number}-signe.${ext}` });
  if (link.error) return new Response('Introuvable', { status: 404 });
  return new Response(null, { status: 302, headers: { Location: link.data.signedUrl, 'Cache-Control': 'no-store' } });
}

/** Opérateur connecté, et demande venant bien de nos pages : un autre site ne doit pas pouvoir agir avec sa session. */
async function operatorFromHere(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin || new URL(origin).host !== req.headers.get('host')) return null;
  return getOperatorForRoute();
}

/** Étape 1 : autorisation d'envoi (le fichier part ensuite directement au stockage). */
export async function POST(req: Request, ctx: RouteContext<'/console/contracts/[id]/signed'>) {
  await connection();
  if (!(await operatorFromHere(req))) return Response.json({ error: 'Non autorisé.' }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { type?: unknown; size?: unknown } | null;
  const { id } = await ctx.params;
  const ticket = await prepareSignedUpload(createSupabaseAdminClient(), id, String(body?.type ?? ''), Number(body?.size ?? 0));
  return ticket.ok ? Response.json({ path: ticket.path, token: ticket.token }) : Response.json({ error: ticket.error }, { status: 400 });
}

/** Étape 2 : vérification du fichier reçu et rattachement au contrat. */
export async function PUT(req: Request, ctx: RouteContext<'/console/contracts/[id]/signed'>) {
  await connection();
  const user = await operatorFromHere(req);
  if (!user) return Response.json({ error: 'Non autorisé.' }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { path?: unknown } | null;
  const { id } = await ctx.params;
  const db = createSupabaseAdminClient();
  const stored = await confirmSignedUpload(db, id, String(body?.path ?? ''));
  if (!stored.ok) return Response.json({ error: stored.error }, { status: 400 });
  const contract = await getContract(db, id);
  await audit({ actorId: user.id, actorEmail: user.email, tenantId: contract?.tenantId, action: 'contract.signed_file', details: { number: contract?.number } });
  return Response.json({ ok: true });
}
