import { connection } from 'next/server';
import { getOperatorForRoute } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { BUCKET, MAX_SIGNED_BYTES, getContract, storeSignedFile } from '@/lib/contracts/service';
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
  const file = await db.storage.from(BUCKET).download(contract.signedFile);
  if (file.error) return new Response('Introuvable', { status: 404 });
  const ext = contract.signedFile.split('.').pop()!;
  return new Response(file.data, {
    headers: {
      'Content-Type': ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : 'image/jpeg',
      'Content-Disposition': `attachment; filename="Contrat-${contract.number}-signe.${ext}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function POST(req: Request, ctx: RouteContext<'/console/contracts/[id]/signed'>) {
  await connection();
  // un autre site ne doit pas pouvoir déposer un fichier avec la session de l'opérateur
  const origin = req.headers.get('origin');
  if (!origin || new URL(origin).host !== req.headers.get('host')) return Response.json({ error: 'Requête refusée.' }, { status: 403 });
  const user = await getOperatorForRoute();
  if (!user) return Response.json({ error: 'Non autorisé.' }, { status: 403 });
  if (Number(req.headers.get('content-length') ?? 0) > MAX_SIGNED_BYTES + 100_000) return Response.json({ error: 'Le fichier doit faire moins de 8 Mo.' }, { status: 413 });
  const file = (await req.formData()).get('file');
  if (!(file instanceof File)) return Response.json({ error: 'Choisissez un fichier.' }, { status: 400 });
  const { id } = await ctx.params;
  const db = createSupabaseAdminClient();
  const stored = await storeSignedFile(db, id, new Uint8Array(await file.arrayBuffer()));
  if (!stored.ok) return Response.json({ error: stored.error }, { status: 400 });
  const contract = await getContract(db, id);
  await audit({ actorId: user.id, actorEmail: user.email, tenantId: contract?.tenantId, action: 'contract.signed_file', details: { number: contract?.number } });
  return Response.json({ ok: true });
}
