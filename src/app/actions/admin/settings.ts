'use server';

import { z } from 'zod';
import { DAY_KEYS } from '@/lib/service';
import { PLATFORMS, isSafeHttpsUrl } from '@/lib/data/delivery';
import { auditAccess } from '@/lib/audit';
import { onlineProvider, paymentsMode } from '@/lib/payments/config';
import { isStripeReady } from '@/lib/data/stripe-ready';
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
  if (!parsed.success) return fail('Certains champs sont invalides. Vérifiez les horaires et les nombres.');
  const v = parsed.data;
  if (!v.acceptTakeaway && !v.acceptDineIn) return fail('Activez au moins un mode : à emporter ou sur place.');
  for (const link of v.deliveryLinks) {
    if (!isSafeHttpsUrl(link.url)) return fail('Une adresse de livraison est invalide : elle doit commencer par https:// (ex. https://www.ubereats.com/…).');
    if (link.platform === 'other' && !link.label) return fail('Donnez un nom à la plateforme « Autre » (ex. Foodles).');
  }
  if (!v.payCounterEnabled && !v.payOnlineEnabled) return fail('Activez au moins un moyen de paiement : au comptoir ou en ligne.');

  const admin = createSupabaseAdminClient();
  if (v.payOnlineEnabled && !onlineProvider(g.access.tenant.is_demo, await isStripeReady(g.access.tenant.id))) {
    if (paymentsMode() === 'off') return fail('Le paiement en ligne n’est pas configuré sur ce serveur.');
    return fail('Le compte Stripe de ce restaurant n’est pas encore prêt à encaisser. Terminez d’abord sa configuration.');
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
    if (current === 'draft' || current === 'configuring') return fail('Ce restaurant n’est pas encore « prêt à vérifier » : terminez sa mise en place depuis sa fiche dans la console.');
    res = await transitionTenant(admin, actor, { slug, to: 'live' });
  } else {
    if (current !== 'live') return fail('Ce restaurant est déjà hors ligne.');
    res = await transitionTenant(admin, actor, { slug, to: 'paused', reason: 'Retiré du public depuis l’éditeur du site' });
  }
  if (!res.ok) return fail(res.error);
  invalidateSite(slug);
  return { ok: true };
}
