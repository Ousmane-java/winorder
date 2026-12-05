import { NextResponse, type NextRequest } from 'next/server';
import { connection } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Arrivée depuis un lien d'invitation (gérant d'un nouveau snack) : le lien contient un jeton à usage unique.
 * On l'échange contre une session, puis on affiche « choisis ton mot de passe ». Un lien périmé ou déjà utilisé mène à la connexion.
 */
export async function GET(request: NextRequest) {
  await connection();
  const tokenHash = request.nextUrl.searchParams.get('token_hash') ?? '';
  const type = request.nextUrl.searchParams.get('type');
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? request.nextUrl.origin).replace(/\/$/, '');
  if (type === 'recovery' && /^[A-Za-z0-9_-]{16,128}$/.test(tokenHash)) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
    if (!error) return NextResponse.redirect(`${base}/auth/reset`);
  }
  return NextResponse.redirect(`${base}/login?error=reset_link`);
}
