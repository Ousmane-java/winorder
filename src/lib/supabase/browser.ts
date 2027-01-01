import { createBrowserClient } from '@supabase/ssr';
import type { Database } from './database.types';
import { cookieFor, sessionOptions, spaceFor } from './space';

const clients = new Map<string, ReturnType<typeof createBrowserClient<Database>>>();

/** Client navigateur : clé publique uniquement. Les droits de lecture sont filtrés par RLS. */
export function getSupabaseBrowserClient() {
  // la même connexion que celle que le serveur utilise pour cette page
  const page = new URL(window.location.href);
  const name = cookieFor(spaceFor(page.pathname, page.searchParams.get('espace')), document.cookie.split(';').map((c) => c.split('=')[0]!.trim()));
  let client = clients.get(name);
  if (!client) {
    const options = sessionOptions(name);
    client = createBrowserClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      isSingleton: false,
      cookieOptions: { ...options.cookieOptions, path: '/', sameSite: 'lax', secure: page.protocol === 'https:' },
      cookies: options.cookies,
    });
    clients.set(name, client);
  }
  return client;
}
