'use server';

import { z } from 'zod';
import { audit } from '@/lib/audit';
import { assertOperator } from '@/lib/auth';
import { deliverById, requeueEmail } from '@/lib/email/outbox';

/** Relance l'envoi d'un e-mail échoué, rebondi ou annulé (opérateur seulement, journalisé). */
export async function retryEmail(id: string): Promise<{ ok: boolean; status?: string; error?: string }> {
  let user;
  try {
    user = await assertOperator();
  } catch {
    return { ok: false, error: 'Action non autorisée.' };
  }
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: 'Requête invalide.' };
  if (!(await requeueEmail(id))) return { ok: false, error: 'Cet e-mail ne peut pas être relancé.' };
  const status = await deliverById(id);
  await audit({ actorId: user.id, actorEmail: user.email, action: 'email.retry', details: { id, status } });
  return { ok: true, status };
}
