'use server';

import { updateTag } from 'next/cache';
import { z } from 'zod';
import { assertOperator } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { applySnackTemplate } from '@/lib/templates/snack';
import { DEFAULT_THEME } from '@/lib/theme';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Json } from '@/lib/supabase/database.types';
import { fail, type ActionResult } from './shared';

const RESERVED = new Set(['admin', 'service', 'login', 'api', 'new', 'fr', 'en', 'auth', 'console', 'demo-template']);

const schema = z.object({
  name: z.string().trim().min(1, 'Le nom est obligatoire.').max(80),
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,40}$/, 'Adresse invalide : lettres minuscules, chiffres et tirets (2 à 41 caractères).'),
  template: z.enum(['snack', 'empty']),
});

const DAILY: [string, string][] = [['11:00', '22:00']];

/** Crée un nouveau snack (hors ligne) à partir du modèle de carte, prêt à être personnalisé. */
export async function createTenant(input: z.infer<typeof schema>): Promise<ActionResult<{ slug: string }>> {
  let operator;
  try {
    operator = await assertOperator();
  } catch {
    return fail('Action non autorisée.');
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Informations invalides.');
  const { name, slug, template } = parsed.data;
  if (RESERVED.has(slug)) return fail('Cette adresse est réservée, choisis-en une autre.');

  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin.from('tenants').select('id').eq('slug', slug).maybeSingle();
  if (existing) return fail('Cette adresse est déjà utilisée.');

  const content = {
    hero: {
      eyebrow: { fr: 'Sur place ou à emporter', en: 'Eat in or takeaway' },
      title: { fr: `${name}\nCommande en deux minutes.`, en: `${name}\nOrder in two minutes.` },
      subtitle: {
        fr: 'Compose ta commande, choisis l’heure de retrait et suis-la en direct.',
        en: 'Build your order, see the pickup time and follow it live.',
      },
    },
    engagementsTitle: { fr: 'Nos engagements', en: 'Our promises' },
    engagements: [
      { icon: 'flame', title: { fr: 'Préparé à la commande', en: 'Made to order' }, text: { fr: 'Chaque commande est lancée en cuisine au moment où elle est validée.', en: 'Every order goes to the kitchen the moment it is confirmed.' } },
      { icon: 'leaf', title: { fr: 'Des produits frais', en: 'Fresh ingredients' }, text: { fr: 'Des ingrédients choisis avec soin, préparés chaque jour.', en: 'Carefully chosen ingredients, prepared every day.' } },
      { icon: 'clock', title: { fr: 'Un retrait rapide', en: 'Fast pickup' }, text: { fr: 'Tu vois l’heure de retrait avant de commander.', en: 'You see the pickup time before ordering.' } },
    ],
  };

  const { data: tenant, error } = await admin
    .from('tenants')
    .insert({
      slug,
      name,
      status: 'draft',
      theme: DEFAULT_THEME as unknown as NonNullable<Json>,
      content: content as unknown as NonNullable<Json>,
      opening_hours: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, DAILY])) as unknown as NonNullable<Json>,
    })
    .select('id')
    .single();
  if (error || !tenant) return fail('Création impossible.');

  if (template === 'snack') {
    try {
      await applySnackTemplate(admin, tenant.id);
    } catch {
      await admin.from('tenants').delete().eq('id', tenant.id);
      return fail('Le modèle de carte n’a pas pu être appliqué.');
    }
  }
  await audit({ actorId: operator.id, actorEmail: operator.email, tenantId: tenant.id, tenantSlug: slug, action: 'tenant.created', details: { name, template } });
  updateTag('tenants');
  return { ok: true, slug };
}
