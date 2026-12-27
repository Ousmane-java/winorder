import { connection } from 'next/server';
import { getOperatorForRoute } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { contractToDocx } from '@/lib/contracts/docx';
import { getContract } from '@/lib/contracts/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** Le contrat en Word, à envoyer au snack. Opérateur uniquement. */
export async function GET(_req: Request, ctx: RouteContext<'/console/contracts/[id]/word'>) {
  await connection();
  const user = await getOperatorForRoute();
  if (!user) return new Response('Non autorisé', { status: 403 });
  const { id } = await ctx.params;
  const contract = await getContract(createSupabaseAdminClient(), id);
  if (!contract) return new Response('Introuvable', { status: 404 });
  await audit({ actorId: user.id, actorEmail: user.email, tenantId: contract.tenantId, action: 'contract.downloaded', details: { number: contract.number, format: 'docx' } });
  return new Response(contractToDocx(contract.document, contract.number), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="Contrat-${contract.number}.docx"`,
      'Cache-Control': 'no-store',
    },
  });
}
