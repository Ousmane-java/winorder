'use server';

import { z } from 'zod';
import { DAY_KEYS } from '@/lib/service';
import { PLATFORMS, isSafeHttpsUrl } from '@/lib/data/delivery';
import { auditAccess } from '@/lib/audit';
import { paymentsMode } from '@/lib/payments/config';
import { transitionTenant } from '@/lib/onboarding/service';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Json } from '@/lib/supabase/database.types';
import { fail, guard, invalidateSite, type ActionResult } from './shared';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const hours = z.object(
  Object.fromEntries(DAY_KEYS.map((d) => [d, z.array(z.tuple([time, time])).max(3)])) as Record<
    (typeof DAY_KEYS)[number],
    z.ZodArray<z.ZodTuple<[typeof time, typeof time]>>
  >,
);

const schema = z.object({
  acceptTakeaway: z.boolean(),
  acceptDineIn: z.boolean(),
  payCounterEnabled: z.boolean(),
  payOnlineEnabled: z.boolean(),
  prepMinutes: z.number().int().min(1).max(180),
  extraMinutesPerOrder: z.number().int().min(0).max(30),
  rushExtraMinutes: z.number().int().min(0).max(120),
  counterExpiryMinutes: z.number().int().min(5).max(480),
  minOrderCents: z.number().int().min(0).max(100_000),
  phone: z.string().trim().max(30),
  address: z.string().trim().max(160),
  mapsUrl: z.union([z.literal(''), z.string().trim().url().max(300)]),
  instagram: z.string().trim().max(40),
  openingHours: hours,
  deliveryLinks: z
    .array(z.object({ platform: z.enum(PLATFORMS), url: z.string().trim().max(500), label: z.string().trim().max(40).optional() }))
    .max(6),
});

export type SettingsInput = z.infer<typeof schema>;

/** Réglages du snack : modifiables par le gérant (horaires, délais, modes de commande, contact). */
export async function saveSettings(slug: string, input: SettingsInput): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail('Certains champs sont invalides. Vérifie les horaires et les nombres.');
  const v = parsed.data;
  if (!v.acceptTakeaway && !v.acceptDineIn) return fail('Active au moins un mode : à emporter ou sur place.');
  for (const link of v.deliveryLinks) {
    if (!isSafeHttpsUrl(link.url)) return fail('Une adresse de livraison est invalide : elle doit commencer par https:// (ex. https://www.ubereats.com/…).');
    if (link.platform === 'other' && !link.label) return fail('Donne un nom à la plateforme « Autre » (ex. Foodles).');
  }
  if (!v.payCounterEnabled && !v.payOnlineEnabled) return fail('Active au moins un moyen de paiement : au comptoir ou en ligne.');

  const admin = createSupabaseAdminClient();
  if (v.payOnlineEnabled) {
    const mode = paymentsMode();
    if (mode === 'off') return fail('Le paiement en ligne n’est pas configuré sur ce serveur.');
    if (mode === 'stripe') {
      const { data: pay } = await admin.from('tenant_payments').select('charges_enabled').eq('tenant_id', g.access.tenant.id).maybeSingle();
      if (!pay?.charges_enabled) return fail('Le compte Stripe de ce snack n’est pas encore prêt à encaisser. Termine d’abord sa configuration.');
    }
  }

  const { error } = await admin
    .from('tenants')
    .update({
      accept_takeaway: v.acceptTakeaway,
      accept_dine_in: v.acceptDineIn,
      pay_counter_enabled: v.payCounterEnabled,
      pay_online_enabled: v.payOnlineEnabled,
      prep_minutes: v.prepMinutes,
      extra_minutes_per_order: v.extraMinutesPerOrder,
      rush_extra_minutes: v.rushExtraMinutes,
      counter_expiry_minutes: v.counterExpiryMinutes,
      min_order_cents: v.minOrderCents,
      phone: v.phone || null,
      address: v.address || null,
      maps_url: v.mapsUrl || null,
      instagram: v.instagram || null,
      opening_hours: v.openingHours as unknown as NonNullable<Json>,
      delivery_links: v.deliveryLinks.map((l) => ({ platform: l.platform, url: l.url, ...(l.platform === 'other' && l.label ? { label: l.label } : {}) })) as unknown as NonNullable<Json>,
    })
    .eq('id', g.access.tenant.id);
  if (error) return fail('Enregistrement impossible.');
  await auditAccess(g.access, 'settings.saved', { onlineEnabled: v.payOnlineEnabled, counterEnabled: v.payCounterEnabled, deliveryLinks: v.deliveryLinks.length });
  invalidateSite(slug);
  return { ok: true };
}

/**
 * Mise en ligne / retrait du site depuis l'éditeur : réservé à l'opérateur, et soumis au cycle de vie du snack
 * (src/lib/onboarding/states.ts) : on ne publie que depuis « prêt à vérifier », « en pause » ou « suspendu », jamais depuis un brouillon,
 * et la publication exige zéro point bloquant. Retirer un snack en ligne le met « en pause » (raison enregistrée).
 */
export async function setTenantStatus(slug: string, status: 'live' | 'draft'): Promise<ActionResult> {
  const g = await guard(slug, 'operator');
  if ('error' in g) return g.error;
  if (status !== 'live' && status !== 'draft') return fail('Statut invalide.');
  const current = g.access.tenant.status;
  const actor = { id: g.access.userId, email: g.access.email };
  const admin = createSupabaseAdminClient();
  let res;
  if (status === 'live') {
    if (current === 'draft' || current === 'configuring') return fail('Ce snack n’est pas encore « prêt à vérifier » : termine sa mise en place depuis sa fiche dans la console.');
    res = await transitionTenant(admin, actor, { slug, to: 'live' });
  } else {
    if (current !== 'live') return fail('Ce snack est déjà hors ligne.');
    res = await transitionTenant(admin, actor, { slug, to: 'paused', reason: 'Retiré du public depuis l’éditeur du site' });
  }
  if (!res.ok) return fail(res.error);
  invalidateSite(slug);
  return { ok: true };
}
