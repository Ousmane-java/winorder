import { NextResponse, type NextRequest } from 'next/server';
import { connection } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Arrivée depuis le lien de l'e-mail : on échange le code contre une session, puis on affiche « nouveau mot de passe ». */
export async function GET(request: NextRequest) {
  await connection();
  const code = request.nextUrl.searchParams.get('code');
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? request.nextUrl.origin).replace(/\/$/, '');
  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${base}/auth/reset`);
  }
  return NextResponse.redirect(`${base}/login?error=reset_link`);
}
