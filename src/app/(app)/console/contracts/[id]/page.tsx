import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { requireOperator } from '@/lib/auth';
import { getContract } from '@/lib/contracts/service';
import { longDate } from '@/lib/contracts/template';
import { CONTRACT_STATUS, missingFields } from '@/lib/contracts/types';
import { businessDate } from '@/lib/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { PageHeader, PageSkeleton } from '@/components/admin/ui';
import { Badge } from '@/components/ui/field';
import { ContractActions } from '@/components/console/contract-actions';
import { ContractPaper } from '@/components/console/contract-document';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Contrat' };

export default function ContractPage(props: PageProps<'/console/contracts/[id]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Contract params={props.params} />
    </Suspense>
  );
}

async function Contract({ params }: Pick<PageProps<'/console/contracts/[id]'>, 'params'>) {
  await connection();
  await requireOperator();
  const contract = await getContract(createSupabaseAdminClient(), (await params).id);
  if (!contract) notFound();
  const [label, tone] = CONTRACT_STATUS[contract.status];
  const missing = contract.status === 'draft' ? missingFields(contract.data) : [];

  return (
    <>
      <div className="print:hidden">
        <p className="mb-2 text-sm">
          <Link href="/console/contracts" className="font-bold text-accent hover:underline">
            ← Tous les contrats
          </Link>
        </p>
        <PageHeader title={contract.clientName} description={`Contrat ${contract.number}${contract.signedOn ? ` · signé le ${longDate(contract.signedOn)}` : ''}`} actions={<Badge tone={tone}>{label}</Badge>} />
        {contract.endReason && <p className="mb-4 rounded-card border border-line bg-surface px-4 py-3 text-sm">Motif de fin : {contract.endReason}</p>}
        {missing.length > 0 && (
          <div className="mb-4 rounded-card border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn">
            <p className="flex items-center gap-2 font-bold">
              <AlertTriangle className="size-4" aria-hidden />À compléter avant d’envoyer (bouton « Modifier »)
            </p>
            <p className="mt-1">{missing.join(' · ')}</p>
          </div>
        )}
        {contract.status === 'draft' && <p className="mb-4 text-sm text-muted">Ce texte est un modèle : faites-le relire une fois par un juriste avant votre première signature.</p>}
      </div>
      <div className="mb-6 print:hidden">
        <ContractActions
          id={contract.id}
          number={contract.number}
          status={contract.status}
          email={contract.data.client.email}
          clientName={contract.clientName}
          today={businessDate(new Date(), 'Europe/Paris')}
          hasSignedFile={Boolean(contract.signedFile)}
          hasSnack={Boolean(contract.tenantId)}
        />
      </div>
      <ContractPaper doc={contract.document} number={contract.number} />
    </>
  );
}
