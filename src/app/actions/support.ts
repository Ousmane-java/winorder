'use server';

import { z } from 'zod';
import { assertOperational } from '@/lib/auth';
import { auditAccess } from '@/lib/audit';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

type Result = { ok: true; id?: string } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const slugSchema = z.string().min(2).max(60);

const ticketSchema = z.object({
  category: z.enum(['outage', 'payment', 'orders', 'menu', 'other']),
  priority: z.enum(['normal', 'urgent']),
  subject: z.string().trim().min(1).max(120),
  message: z.string().trim().min(1).max(4000),
});

/** Un snack (gérant ou équipe) écrit à l'opérateur Winorder : panne, paiement, commande, menu… */
export async function createTicket(slug: string, input: z.infer<typeof ticketSchema>): Promise<Result> {
  let access;
  try {
    access = await assertOperational(slugSchema.parse(slug), 'staff');
  } catch {
    return fail('Action non autorisée.');
  }
  const parsed = ticketSchema.safeParse(input);
  if (!parsed.success) return fail('Indiquez un sujet (120 caractères max) et votre message.');
  const v = parsed.data;
  const admin = createSupabaseAdminClient();

  // anti-abus : 10 conversations par heure et par snack au maximum
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from('support_tickets').select('id', { count: 'exact', head: true }).eq('tenant_id', access.tenant.id).gte('created_at', since);
  if ((count ?? 0) >= 10) return fail('Trop de messages en peu de temps. Appelez-nous si c’est urgent.');

  const { data: ticket, error } = await admin
    .from('support_tickets')
    .insert({ tenant_id: access.tenant.id, created_by: access.userId, created_by_email: access.email, category: v.category, priority: v.priority, subject: v.subject })
    .select('id')
    .single();
  if (error || !ticket) return fail('Envoi impossible pour le moment.');
  await admin.from('support_messages').insert({ ticket_id: ticket.id, author_role: 'tenant', author_email: access.email, body: v.message });
  await auditAccess(access, 'support.ticket_created', { ticket: ticket.id, category: v.category, priority: v.priority });
  return { ok: true, id: ticket.id };
}

const replySchema = z.object({ ticketId: z.string().uuid(), body: z.string().trim().min(1).max(4000) });

export async function replyAsTenant(slug: string, input: z.infer<typeof replySchema>): Promise<Result> {
  let access;
  try {
    access = await assertOperational(slugSchema.parse(slug), 'staff');
  } catch {
    return fail('Action non autorisée.');
  }
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return fail('Écrivez un message (4000 caractères maximum).');
  const admin = createSupabaseAdminClient();
  // la conversation doit appartenir à CE snack
  const { data: ticket } = await admin.from('support_tickets').select('id').eq('id', parsed.data.ticketId).eq('tenant_id', access.tenant.id).maybeSingle();
  if (!ticket) return fail('Conversation introuvable.');
  const { error } = await admin.from('support_messages').insert({ ticket_id: ticket.id, author_role: 'tenant', author_email: access.email, body: parsed.data.body });
  if (error) return fail('Envoi impossible.');
  await admin.from('support_tickets').update({ operator_unread: true, status: 'open', updated_at: new Date().toISOString() }).eq('id', ticket.id);
  return { ok: true };
}

/** Le snack a lu les réponses : le badge « non lu » disparaît. */
export async function markTicketRead(slug: string, ticketId: string): Promise<void> {
  try {
    const access = await assertOperational(slugSchema.parse(slug), 'staff');
    if (!z.string().uuid().safeParse(ticketId).success) return;
    await createSupabaseAdminClient().from('support_tickets').update({ tenant_unread: false }).eq('id', ticketId).eq('tenant_id', access.tenant.id);
  } catch {
    /* ignoré */
  }
}
