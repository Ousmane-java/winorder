import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from './database.types';
import { cookieFor, sessionOptions, type Space } from './space';

/** Rafraîchit la session Supabase (cookies) à chaque requête protégée. */
export async function updateSession(request: NextRequest, space: Space) {
  let response = NextResponse.next({ request });
  const options = sessionOptions(cookieFor(space, request.cookies.getAll().map((c) => c.name)));

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: options.cookieOptions,
      cookies: {
        ...options.cookies,
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, { ...options, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { response, user };
}
