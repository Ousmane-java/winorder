import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies, headers } from 'next/headers';
import type { Database } from './database.types';
import { SPACE_HEADER, cookieFor, parseSpace, sessionOptions, type Space } from './space';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;

/**
 * Réglages de sécurité ajoutés aux cookies de session : « Secure » (jamais envoyés en clair) en production, « SameSite=Lax »
 * (pas envoyés lors d'une requête déclenchée par un autre site). Ils ne sont pas « HttpOnly » : l'écran de service lit la session
 * dans le navigateur pour recevoir les commandes en direct (voir docs/SECURITE.md, risque connu).
 */
export const COOKIE_SECURITY = { secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' };
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/** Dans quel espace (Winorder, tel snack…) se trouve la page en cours ? Transmis par le proxy. */
export async function currentSpace(): Promise<Space> {
  return parseSpace((await headers()).get(SPACE_HEADER));
}

/** Client lié à UNE connexion précise, désignée par le nom de son cookie. */
export async function createSupabaseCookieClient(name: string) {
  const cookieStore = await cookies();
  const options = sessionOptions(name);
  return createServerClient<Database>(url, anonKey, {
    cookieOptions: options.cookieOptions,
    cookies: {
      ...options.cookies,
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const c of cookiesToSet) cookieStore.set(c.name, c.value, { ...c.options, ...COOKIE_SECURITY });
        } catch {
          // Appelé depuis un Server Component : le proxy rafraîchit déjà la session.
        }
      },
    },
  });
}

/**
 * Client lié à la session de l'utilisateur connecté dans l'espace de la page en cours.
 * À n'utiliser que dans un contexte dynamique (derrière un <Suspense>, dans une Server Action).
 */
export async function createSupabaseServerClient() {
  const names = (await cookies()).getAll().map((c) => c.name);
  return createSupabaseCookieClient(cookieFor(await currentSpace(), names));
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
