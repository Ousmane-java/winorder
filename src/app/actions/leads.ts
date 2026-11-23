'use server';

import { createHash } from 'node:crypto';
import { headers } from 'next/headers';
import { z } from 'zod';
import { assertOperator } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

const METHODS = ['phone', 'messages', 'platform', 'website', 'none', 'other'] as const;

const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const leadSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    snack: z.string().trim().min(1).max(100),
    city: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
    phone: z.preprocess(emptyToUndefined, z.string().trim().min(6).max(30).regex(/^[\d+\s().-]+$/).optional()),
    email: z.preprocess(emptyToUndefined, z.string().trim().max(120).email().optional()),
    method: z.enum(METHODS).optional(),
    message: z.preprocess(emptyToUndefined, z.string().trim().max(600).optional()),
    source: z.preprocess(emptyToUndefined, z.string().trim().max(60).optional()),
    consent: z.literal(true),
    // pièges à robots : un humain ne remplit jamais ce champ caché et ne valide pas le formulaire en moins de 2 secondes
    company: z.string().max(200).optional(),
    elapsedMs: z.number().min(0).max(86_400_000),
  })
  .refine((v) => v.phone || v.email, { message: 'contact' });

export type RequestDemoResult = { ok: true } | { ok: false; error: 'invalid' | 'contact' | 'rate_limited' | 'generic' };

/** Demande de démo depuis le site marketing. Enregistrée côté serveur ; l'opérateur la voit dans l'admin. */
export async function requestDemo(input: unknown): Promise<RequestDemoResult> {
  const parsed = leadSchema.safeParse(input);
  if (!parsed.success) {
    const contactMissing = parsed.error.issues.some((i) => i.message === 'contact');
    return { ok: false, error: contactMissing ? 'contact' : 'invalid' };
  }
  const v = parsed.data;

  // robot détecté : on répond « ok » sans rien enregistrer (inutile de lui apprendre qu'il a été repéré)
  if (v.company || v.elapsedMs < 2500) return { ok: true };

  try {
    const h = await headers();
    const ip = (h.get('x-forwarded-for') ?? 'local').split(',')[0]!.trim();
    const ipHash = createHash('sha256').update(`lead:${ip}:${h.get('user-agent') ?? ''}`).digest('hex').slice(0, 32);
    const admin = createSupabaseAdminClient();

    const since = new Date(Date.now() - 60 * 60_000).toISOString();
    const { count } = await admin.from('demo_requests').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', since);
    if ((count ?? 0) >= 3) return { ok: false, error: 'rate_limited' };

    const { error } = await admin.from('demo_requests').insert({
      name: v.name,
      snack_name: v.snack,
      city: v.city ?? null,
      phone: v.phone ?? null,
      email: v.email ?? null,
      current_method: v.method ?? null,
      message: v.message ?? null,
      source: v.source ?? null,
      ip_hash: ipHash,
      consent_at: new Date().toISOString(),
    });
    if (error) {
      console.error('requestDemo insert', error.message);
      return { ok: false, error: 'generic' };
    }
    return { ok: true };
  } catch (e) {
    console.error('requestDemo', e instanceof Error ? e.message : e);
    return { ok: false, error: 'generic' };
  }
}

const updateSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['new', 'contacted', 'demo_done', 'won', 'lost']),
  note: z.string().trim().max(1000),
});

/** Suivi d'une demande (statut + note) : réservé à l'opérateur. */
export async function updateLead(input: z.infer<typeof updateSchema>): Promise<{ ok: boolean }> {
  let operator;
  try {
    operator = await assertOperator();
  } catch {
    return { ok: false };
  }
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  const { error } = await createSupabaseAdminClient()
    .from('demo_requests')
    .update({ status: parsed.data.status, operator_note: parsed.data.note || null })
    .eq('id', parsed.data.id);
  if (!error) await audit({ actorId: operator.id, actorEmail: operator.email, action: 'lead.updated', details: { lead: parsed.data.id, status: parsed.data.status } });
  return { ok: !error };
}
