import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { connection } from 'next/server';
import { createSupabaseAdminClient, createSupabaseAnonClient } from '@/lib/supabase/server';
import { fetchCatalog } from './catalog';
import { toPublicTenant, type PublicTenant } from './tenant';
import { isStripeReady } from './stripe-ready';
import type { Catalog } from '@/lib/catalog/types';

export type SiteData = { tenant: PublicTenant; catalog: Catalog };

/**
 * Données publiques d'un snack (infos + carte). Mises en cache et "taguées" :
 * quand l'admin enregistre un changement, il invalide `tenant:<slug>` et le site se met à jour tout de suite.
 * RLS garantit que seul un snack "en ligne" est lisible ici.
 */
export async function getSiteData(slug: string): Promise<SiteData | null> {
  'use cache';
  cacheTag(`tenant:${slug}`);
  cacheLife('minutes');

  const supabase = createSupabaseAnonClient();
  const { data: row, error } = await supabase.from('tenants').select('*').eq('slug', slug).maybeSingle();
  if (error || !row) return null;
  const [catalog, stripeReady] = await Promise.all([fetchCatalog(supabase, row.id), isStripeReady(row.id)]);
  return { tenant: toPublicTenant(row, stripeReady), catalog };
}

/** Snacks en ligne (page d'accueil de la plateforme). */
export async function getLiveTenants(): Promise<{ slug: string; name: string; isDemo: boolean }[]> {
  'use cache';
  cacheTag('tenants');
  cacheLife('minutes');
  const supabase = createSupabaseAnonClient();
  const { data } = await supabase.from('tenants').select('slug, name, is_demo').eq('status', 'live').order('name');
  return (data ?? []).map((t) => ({ slug: t.slug, name: t.name, isDemo: t.is_demo }));
}

/** Nombre de commandes payées en cours de préparation (sert à estimer l'attente). Toujours frais. */
export async function getQueueCount(tenantId: string): Promise<number> {
  await connection();
  const admin = createSupabaseAdminClient();
  const { count } = await admin
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('status', 'preparing');
  return count ?? 0;
}
