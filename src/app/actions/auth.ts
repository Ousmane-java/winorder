'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { passwordSchema } from '@/lib/password';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const schema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

export type SignInState = { error: string | null };

/** N'autorise que des redirections internes (jamais vers un autre site). */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === 'string' ? value : '';
  return next.startsWith('/') && !next.startsWith('//') ? next : '/admin';
}

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = schema.safeParse({ email: formData.get('email'), password: formData.get('password') });
  if (!parsed.success) return { error: 'Adresse e-mail ou mot de passe invalide.' };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    await audit({ actorEmail: parsed.data.email, action: 'auth.login_failed' });
    return { error: 'Adresse e-mail ou mot de passe incorrect.' };
  }
  await audit({ actorId: data.user.id, actorEmail: data.user.email ?? parsed.data.email, action: 'auth.login' });

  redirect(safeNext(formData.get('next')));
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}

/* ------------------------------------------------------------------ mot de passe oublié / changement */

export type FormState = { error: string | null; done?: boolean };

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3210').replace(/\/$/, '');

/**
 * « Mot de passe oublié » : envoie un lien de réinitialisation par e-mail.
 * La réponse est TOUJOURS la même, que l'adresse existe ou non (on ne révèle pas quels comptes existent).
 * Le lien renvoie vers notre site (adresse fixée côté serveur, jamais lue dans la requête).
 */
export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.string().trim().toLowerCase().email().max(120).safeParse(formData.get('email'));
  if (!parsed.success) return { error: 'Saisis une adresse e-mail valide.' };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${siteUrl()}/auth/callback` });
  await audit({ actorEmail: parsed.data, action: 'auth.reset_requested', details: { ok: !error } });
  if (error && /rate|limit|seconds/i.test(error.message)) return { error: 'Un e-mail vient d’être envoyé. Attends une minute avant de réessayer.' };
  return { error: null, done: true };
}

/** Choix du nouveau mot de passe après le clic sur le lien reçu par e-mail (la session de récupération est déjà ouverte). */
export async function setNewPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: 'Ce lien a expiré. Demande un nouveau lien.' };
  const pw = passwordSchema.safeParse(formData.get('password'));
  if (!pw.success) return { error: pw.error.issues[0]?.message ?? 'Mot de passe trop faible.' };
  if (formData.get('password') !== formData.get('confirm')) return { error: 'Les deux mots de passe ne sont pas identiques.' };
  const { error } = await supabase.auth.updateUser({ password: pw.data, data: { must_change_password: false } });
  if (error) return { error: error.message.toLowerCase().includes('different') ? 'Choisis un mot de passe différent de l’ancien.' : 'Impossible de changer le mot de passe pour le moment.' };
  await audit({ actorId: auth.user.id, actorEmail: auth.user.email, action: 'auth.password_changed', details: { via: 'reset_link' } });
  redirect('/admin');
}

/** Changement depuis « Mon compte » : l'ancien mot de passe est revérifié avant tout. */
export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.email) return { error: 'Session expirée : reconnecte-toi.' };
  const current = String(formData.get('current') ?? '');
  const next = passwordSchema.safeParse(formData.get('password'));
  if (!next.success) return { error: next.error.issues[0]?.message ?? 'Mot de passe trop faible.' };
  if (formData.get('password') !== formData.get('confirm')) return { error: 'Les deux mots de passe ne sont pas identiques.' };
  if (next.data === current) return { error: 'Le nouveau mot de passe doit être différent de l’ancien.' };

  const check = await supabase.auth.signInWithPassword({ email: auth.user.email, password: current });
  if (check.error) {
    await audit({ actorId: auth.user.id, actorEmail: auth.user.email, action: 'auth.password_change_failed' });
    return { error: 'Ton mot de passe actuel est incorrect.' };
  }
  const { error } = await supabase.auth.updateUser({ password: next.data, data: { must_change_password: false } });
  if (error) return { error: 'Impossible de changer le mot de passe pour le moment.' };
  await audit({ actorId: auth.user.id, actorEmail: auth.user.email, action: 'auth.password_changed', details: { via: 'account' } });
  return { error: null, done: true };
}

/** Déconnecte cet appareil ET tous les autres (si un téléphone est perdu, par exemple). */
export async function signOutEverywhere() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  await supabase.auth.signOut({ scope: 'global' });
  if (data.user) await audit({ actorId: data.user.id, actorEmail: data.user.email, action: 'auth.signout_everywhere' });
  redirect('/login');
}
