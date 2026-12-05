import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { createSupabaseAdminClient, createSupabaseAnonClient } from '@/lib/supabase/server';
import { parseLegalRow, type PublicLegal } from './types';

/**
 * Fiche légale publiée d'un snack (mise en cache, invalidée avec le reste du site : tag `tenant:<slug>`).
 * Lecture avec la clé publique : RLS ne laisse voir la fiche que d'un snack EN LIGNE.
 */
export async function getPublicLegal(slug: string, tenantId: string): Promise<PublicLegal> {
  'use cache';
  cacheTag(`tenant:${slug}`);
  cacheLife('minutes');
  const { data } = await createSupabaseAnonClient().from('tenant_legal').select('*').eq('tenant_id', tenantId).maybeSingle();
  return parseLegalRow(data);
}

/** Fiche légale pour l'administration (toujours à jour, tous statuts). Réservé au serveur. */
export async function getLegalForAdmin(tenantId: string): Promise<PublicLegal> {
  const { data } = await createSupabaseAdminClient().from('tenant_legal').select('*').eq('tenant_id', tenantId).maybeSingle();
  return parseLegalRow(data);
}
