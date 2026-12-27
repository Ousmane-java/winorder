'use server';

import { z } from 'zod';
import { assertOperator } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { applyTerms, deleteDraft, saveCompany, saveContract, setContractStatus, getContract } from '@/lib/contracts/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** Contrats Winorder ↔ snacks : réservés à l'opérateur. */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const denied = { ok: false as const, error: 'Action non autorisée.' };
const uuid = z.string().uuid();

async function operator() {
  try {
    return await assertOperator();
  } catch {
    return null;
  }
}

export async function saveCompanyInfo(input: unknown): Promise<Result> {
  const op = await operator();
  if (!op) return denied;
  const res = await saveCompany(createSupabaseAdminClient(), input);
  if (res.ok) await audit({ actorId: op.id, actorEmail: op.email, action: 'contract.company_saved' });
  return res;
}

export async function saveContractDraft(input: { id?: string; tenantId: string | null; data: unknown }): Promise<Result<{ id: string }>> {
  const op = await operator();
  if (!op) return denied;
  if ((input.id && !uuid.safeParse(input.id).success) || (input.tenantId && !uuid.safeParse(input.tenantId).success)) return { ok: false, error: 'Requête invalide.' };
  const res = await saveContract(createSupabaseAdminClient(), input, op.email ?? null);
  if (!res.ok) return res;
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: input.tenantId, action: input.id ? 'contract.updated' : 'contract.created', details: { number: res.number } });
  return { ok: true, id: res.id };
}

const statusSchema = z.object({
  id: uuid,
  to: z.enum(['sent', 'signed', 'terminated', 'cancelled']),
  date: z.string().max(10).optional(),
  reason: z.string().max(500).optional(),
  apply: z.boolean().optional(),
});

export async function changeContractStatus(input: z.infer<typeof statusSchema>): Promise<Result<{ warning?: string }>> {
  const op = await operator();
  if (!op) return denied;
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Requête invalide.' };
  const db = createSupabaseAdminClient();
  const res = await setContractStatus(db, parsed.data.id, parsed.data.to, parsed.data);
  if (!res.ok) return res;
  await audit({ actorId: op.id, actorEmail: op.email, tenantId: res.contract.tenantId, action: 'contract.status', details: { number: res.contract.number, to: parsed.data.to } });
  if (parsed.data.to === 'signed' && parsed.data.apply) {
    const applied = await applyTerms(db, res.contract);
    if (!applied.ok) return { ok: true, warning: `Contrat signé, mais : ${applied.error}` };
    await audit({ actorId: op.id, actorEmail: op.email, tenantId: res.contract.tenantId, action: 'contract.applied', details: { number: res.contract.number } });
  }
  return { ok: true };
}

export async function applyContractTerms(id: string): Promise<Result> {
  const op = await operator();
  if (!op) return denied;
  const db = createSupabaseAdminClient();
  const contract = await getContract(db, id);
  if (!contract) return { ok: false, error: 'Contrat introuvable.' };
  const res = await applyTerms(db, contract);
  if (res.ok) await audit({ actorId: op.id, actorEmail: op.email, tenantId: contract.tenantId, action: 'contract.applied', details: { number: contract.number } });
  return res;
}

export async function deleteContractDraft(id: string): Promise<Result> {
  const op = await operator();
  if (!op) return denied;
  if (!uuid.safeParse(id).success) return { ok: false, error: 'Requête invalide.' };
  const res = await deleteDraft(createSupabaseAdminClient(), id);
  if (res.ok) await audit({ actorId: op.id, actorEmail: op.email, action: 'contract.deleted', details: { id } });
  return res;
}
