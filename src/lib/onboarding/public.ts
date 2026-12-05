import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { publicUnavailability } from './states';

export type Unavailability = { kind: 'soon' | 'paused' | 'closed'; name: string | null };

/**
 * Pourquoi l'adresse d'un snack n'affiche pas son site ? (null = elle n'existe pas, ou le snack est en ligne.)
 * N'expose JAMAIS la raison interne d'un changement d'état, ni le nom d'un snack encore en préparation, suspendu ou archivé.
 */
export async function getUnavailability(slug: string): Promise<Unavailability | null> {
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return null;
  const { data } = await createSupabaseAdminClient().from('tenants').select('name, status').eq('slug', slug).maybeSingle();
  if (!data) return null;
  const u = publicUnavailability(data.status);
  if (!u) return null;
  return { kind: u.kind, name: u.showName ? data.name : null };
}
