import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { Database } from './database.types';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;

/**
 * Réglages de sécurité ajoutés aux cookies de session : « Secure » (jamais envoyés en clair) en production, « SameSite=Lax »
 * (pas envoyés lors d'une requête déclenchée par un autre site). Ils ne sont pas « HttpOnly » : l'écran de service lit la session
 * dans le navigateur pour recevoir les commandes en direct (voir docs/SECURITE.md, risque connu).
 */
export const COOKIE_SECURITY = { secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' };
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/**
 * Client lié à la session de l'utilisateur connecté (cookies).
 * À n'utiliser que dans un contexte dynamique (derrière un <Suspense>, dans une Server Action).
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, { ...options, ...COOKIE_SECURITY });
        } catch {
          // Appelé depuis un Server Component : le proxy rafraîchit déjà la session.
        }
      },
    },
  });
}

/** Client public (clé anon, sans session) : pour les données lisibles par tous, y compris dans `use cache`. */
export function createSupabaseAnonClient() {
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Client administrateur (clé service_role) : contourne RLS.
 * SERVEUR UNIQUEMENT — chaque appelant doit avoir vérifié les droits avant de s'en servir.
 */
export function createSupabaseAdminClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new Error('SUPABASE_SERVICE_ROLE_KEY manquante');
  return createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
