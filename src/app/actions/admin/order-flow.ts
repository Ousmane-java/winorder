'use server';

import { z } from 'zod';
import { auditAccess } from '@/lib/audit';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { fail, guard, invalidateSite, type ActionResult } from './shared';

const schema = z
  .object({
    scheduleEnabled: z.boolean(),
    preorderEnabled: z.boolean(),
    preorderCounterAllowed: z.boolean(),
    scheduleSlotMinutes: z.number().int().refine((n) => [5, 10, 15, 20, 30, 60].includes(n), 'Durée de créneau invalide.'),
    scheduleMinLeadMinutes: z.number().int().min(0).max(240),
    scheduleCapacity: z.number().int().min(0).max(200),
    scheduleReleaseMinutes: z.number().int().min(0).max(120),
    tableMode: z.enum(['off', 'optional', 'required']),
    tableCount: z.number().int().min(0).max(99),
    customerCancelWindowMinutes: z.number().int().min(0).max(30),
    alertOrangeMinutes: z.number().int().min(1).max(120),
    alertRedMinutes: z.number().int().min(1).max(240),
  })
  .refine((v) => v.alertRedMinutes > v.alertOrangeMinutes, { message: 'Le seuil rouge doit être plus grand que le seuil orange.' });

export type OrderFlowInput = z.infer<typeof schema>;

/** Réglages du parcours de commande : commander pour plus tard, numéro de table, annulation par le client, alertes de la cuisine. */
export async function saveOrderFlow(slug: string, input: OrderFlowInput): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Réglages invalides.');
  const v = parsed.data;
  const { error } = await createSupabaseAdminClient()
    .from('tenants')
    .update({
      schedule_enabled: v.scheduleEnabled,
      preorder_enabled: v.preorderEnabled,
      preorder_counter_allowed: v.preorderCounterAllowed,
      schedule_slot_minutes: v.scheduleSlotMinutes,
      schedule_min_lead_minutes: v.scheduleMinLeadMinutes,
      schedule_capacity: v.scheduleCapacity,
      schedule_release_minutes: v.scheduleReleaseMinutes,
      table_mode: v.tableMode,
      table_count: v.tableCount,
      customer_cancel_window_minutes: v.customerCancelWindowMinutes,
      alert_orange_minutes: v.alertOrangeMinutes,
      alert_red_minutes: v.alertRedMinutes,
    })
    .eq('id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  await auditAccess(g.access, 'settings.order_flow_changed', { ...v });
  invalidateSite(slug);
  return { ok: true };
}
