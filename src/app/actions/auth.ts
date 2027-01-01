'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { getAssurance, isMfaRequiredForUser } from '@/lib/auth';
import { passwordSchema } from '@/lib/password';
import { RULES, clientIp, hashIdentity, rateLimitPeek, rateLimitReset, rateLimitTake, waitText, type RateResult } from '@/lib/rate-limit';
import { safeNext } from '@/lib/security/safe-redirect';
import { createSupabaseAdminClient, createSupabaseAnonClient, createSupabaseCookieClient, createSupabaseServerClient, currentSpace } from '@/lib/supabase/server';
import { MAX_SESSIONS, RESET_COOKIE, cookieFor, homeOf, loginTargets, sessionNames, withSpace, type LoginSnack } from '@/lib/supabase/space';
import type { Session } from '@supabase/supabase-js';

const schema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});

export type SignInState = { error: string | null };

const blockedMessage = (r: RateResult) =>
  r.degraded ? 'Service momentanément indisponible. Réessayez dans un instant.' : `Trop de tentatives. Réessayez dans ${waitText(r.retryAfterSeconds)}.`;

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = schema.safeParse({ email: formData.get('email'), password: formData.get('password') });
  if (!parsed.success) return { error: 'Adresse e-mail ou mot de passe invalide.' };
  const { email, password } = parsed.data;
  const ip = clientIp(await headers());
  const ipHash = hashIdentity(ip);

  // Freins PARTAGÉS entre serveurs (compteurs en base). Ils s'appliquent que le compte existe ou non : on ne révèle rien.
  // 1) toutes les tentatives d'une adresse (large : toute l'équipe d'un snack partage la même box) ;
  // 2) les ÉCHECS pour ce compte depuis cette adresse, puis pour ce compte toutes adresses confondues.
  const account = [email, ip];
  const byIp = await rateLimitTake(RULES.loginIp, ip, { failOpen: false });
  if (!byIp.ok) return { error: blockedMessage(byIp) };
  const [failsHere, failsAnywhere] = await Promise.all([
    rateLimitPeek(RULES.loginAccount, account, { failOpen: false }),
    rateLimitPeek(RULES.loginEmail, email, { failOpen: false }),
  ]);
  if (!failsHere.ok || !failsAnywhere.ok) {
    await audit({ actorEmail: email, action: 'auth.login_blocked', ipHash });
    return { error: blockedMessage(failsHere.ok ? failsAnywhere : failsHere) };
  }

  // le mot de passe est vérifié sans rien enregistrer : on ne sait pas encore dans quel espace ouvrir la session
  const { data, error } = await createSupabaseAnonClient().auth.signInWithPassword({ email, password });
  if (error || !data.user || !data.session) {
    await Promise.all([rateLimitTake(RULES.loginAccount, account, { failOpen: false }), rateLimitTake(RULES.loginEmail, email, { failOpen: false })]);
    await audit({ actorEmail: email, action: 'auth.login_failed', ipHash });
    return { error: 'Adresse e-mail ou mot de passe incorrect.' };
  }
  await rateLimitReset(RULES.loginAccount, account);
  await audit({ actorId: data.user.id, actorEmail: data.user.email ?? email, action: 'auth.login', ipHash });

  const { next, space } = await openSessions(data.user.id, data.session, { email, password }, safeNext(formData.get('next')));
  // double authentification : code à valider si le compte l'a activée ; activation exigée si elle est obligatoire pour ce compte
  const hasFactor = (data.user.factors ?? []).some((f) => f.factor_type === 'totp' && f.status === 'verified');
  if (hasFactor) redirect(withSpace(`/auth/mfa?next=${encodeURIComponent(next)}`, space));
  if (await isMfaRequiredForUser(data.user.id)) redirect(withSpace(`/account?mfa=required&next=${encodeURIComponent(next)}`, space));
  redirect(next);
}

/** Enregistre la connexion dans le ou les espaces de ce compte, sans toucher aux connexions des autres comptes. */
async function openSessions(userId: string, session: Session, login: { email: string; password: string }, wanted: string) {
  const admin = createSupabaseAdminClient();
  const [{ data: platform }, { data: members }] = await Promise.all([
    admin.from('platform_admins').select('user_id').eq('user_id', userId).maybeSingle(),
    admin.from('tenant_members').select('role, tenants!inner(slug)').eq('user_id', userId),
  ]);
  const snacks: LoginSnack[] = (members ?? []).map((m) => ({ slug: (m.tenants as unknown as { slug: string }).slug, role: m.role === 'staff' ? 'staff' : 'manager' }));
  const target = loginTargets({ operator: Boolean(platform), snacks, next: wanted });

  const store = await cookies();
  // anciens cookies (une seule connexion pour tout le site) et connexions en trop : on libère la place
  const obsolete = sessionNames(store.getAll().map((c) => c.name)).filter((n) => n.startsWith('wo-snack-') && !target.cookies.includes(n)).slice(Math.max(0, MAX_SESSIONS - 1 - target.cookies.length));
  for (const c of store.getAll()) if (/^sb-.+-auth-token/.test(c.name) || obsolete.some((n) => c.name === n || c.name.startsWith(`${n}.`))) store.delete(c.name);

  for (const [index, name] of target.cookies.entries()) {
    const client = await createSupabaseCookieClient(name);
    // chaque espace a sa propre session : partager un jeton entre deux cookies les déconnecterait l'un l'autre
    if (index === 0) await client.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
    else await client.auth.signInWithPassword(login);
  }
  return target;
}

/** Ferme, dans ce navigateur, toutes les connexions du compte courant ; les autres comptes restent connectés. */
async function signOutThisAccount(scope: 'local' | 'global') {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    const names = (await cookies()).getAll().map((c) => c.name);
    const current = cookieFor(await currentSpace(), names);
    // la connexion en cours est fermée en dernier : « partout » a besoin d’elle pour atteindre les autres appareils
    for (const name of sessionNames(names).filter((n) => n !== current)) {
      const client = await createSupabaseCookieClient(name);
      const { data: other } = await client.auth.getUser();
      if (other.user?.id === data.user.id) await client.auth.signOut({ scope: 'local' });
    }
  }
  await supabase.auth.signOut({ scope });
  return data.user;
}

export async function signOut() {
  // « local » : seulement cet appareil. Sinon le gérant qui se déconnecte sur son téléphone couperait la tablette de la cuisine
  // (« Se déconnecter partout » reste disponible dans Mon compte).
  const space = await currentSpace();
  await signOutThisAccount('local');
  redirect(space === 'auto' ? '/login' : `/login?next=${encodeURIComponent(homeOf(space))}`);
}

/* ------------------------------------------------------------------ mot de passe oublié / changement */

export type FormState = { error: string | null; done?: boolean };

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3210').replace(/\/$/, '');

/**
 * « Mot de passe oublié » : envoie un lien de réinitialisation par e-mail.
 * La réponse est TOUJOURS la même, que l'adresse existe ou non, que l'e-mail soit parti ou non (on ne révèle pas quels comptes
 * existent). La seule exception est le frein par ADRESSE DU CLIENT, qui ne dépend pas du compte.
 * Le lien renvoie vers notre site (adresse fixée côté serveur, jamais lue dans la requête).
 */
export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.string().trim().toLowerCase().email().max(120).safeParse(formData.get('email'));
  if (!parsed.success) return { error: 'Saisissez une adresse e-mail valide.' };
  const ip = clientIp(await headers());
  const byIp = await rateLimitTake(RULES.forgotIp, ip, { failOpen: false });
  if (!byIp.ok) return { error: `Trop de demandes depuis ce réseau. Réessayez dans ${waitText(byIp.retryAfterSeconds)}.` };
  const byEmail = await rateLimitTake(RULES.forgotEmail, parsed.data, { failOpen: false });
  let sent = false;
  if (byEmail.ok) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${siteUrl()}/auth/callback` });
    sent = !error;
  }
  await audit({ actorEmail: parsed.data, action: 'auth.reset_requested', ipHash: hashIdentity(ip), details: { ok: sent, throttled: !byEmail.ok } });
  return { error: null, done: true };
}

/** Choix du nouveau mot de passe après le clic sur le lien reçu par e-mail (la session de récupération est déjà ouverte). */
export async function setNewPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: 'Ce lien a expiré. Demandez un nouveau lien.' };
  // un compte protégé par un code doit le valider avant de changer son mot de passe
  const assurance = await getAssurance();
  if (assurance.hasVerifiedFactor && assurance.level !== 'aal2') redirect(withSpace('/auth/mfa?next=/auth/reset', 'reinit'));
  const pw = passwordSchema.safeParse(formData.get('password'));
  if (!pw.success) return { error: pw.error.issues[0]?.message ?? 'Mot de passe trop faible.' };
  if (formData.get('password') !== formData.get('confirm')) return { error: 'Les deux mots de passe ne sont pas identiques.' };
  const { error } = await supabase.auth.updateUser({ password: pw.data, data: { must_change_password: false } });
  if (error) return { error: error.message.toLowerCase().includes('different') ? 'Choisissez un mot de passe différent de l’ancien.' : 'Impossible de changer le mot de passe pour le moment.' };
  // les autres appareils connectés avec l'ancien mot de passe sont déconnectés (quelqu'un l'avait peut-être)
  await supabase.auth.signOut({ scope: 'others' });
  await audit({ actorId: auth.user.id, actorEmail: auth.user.email, action: 'auth.password_changed', details: { via: 'reset_link' } });
  const { data: current } = await supabase.auth.getSession();
  if (!current.session || !auth.user.email) redirect('/login');
  const { next } = await openSessions(auth.user.id, current.session, { email: auth.user.email, password: pw.data }, '/admin');
  // la session provisoire est seulement oubliée (la fermer couperait celle qu'on vient d'ouvrir avec les mêmes jetons)
  const store = await cookies();
  for (const c of store.getAll()) if (c.name === RESET_COOKIE || c.name.startsWith(`${RESET_COOKIE}.`)) store.delete(c.name);
  redirect(next);
}

/** Changement depuis « Mon compte » : l'ancien mot de passe est revérifié avant tout. */
export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.email) return { error: 'Session expirée : reconnectez-vous.' };
  const assurance = await getAssurance();
  if (assurance.hasVerifiedFactor && assurance.level !== 'aal2') {
    const space = await currentSpace();
    redirect(withSpace(`/auth/mfa?next=${encodeURIComponent(withSpace('/account', space))}`, space));
  }
  const current = String(formData.get('current') ?? '');
  const next = passwordSchema.safeParse(formData.get('password'));
  if (!next.success) return { error: next.error.issues[0]?.message ?? 'Mot de passe trop faible.' };
  if (formData.get('password') !== formData.get('confirm')) return { error: 'Les deux mots de passe ne sont pas identiques.' };
  if (next.data === current) return { error: 'Le nouveau mot de passe doit être différent de l’ancien.' };

  // frein sur les mots de passe actuels FAUX (quelqu'un qui aurait volé une session ne doit pas pouvoir deviner l'ancien)
  const gate = await rateLimitPeek(RULES.passwordChange, auth.user.id, { failOpen: false });
  if (!gate.ok) return { error: `Trop d'essais. Réessayez dans ${waitText(gate.retryAfterSeconds)}.` };
  // vérification avec un client SANS session : sinon la session actuelle (code déjà validé) serait remplacée par une session « mot de passe seul »
  const check = await createSupabaseAnonClient().auth.signInWithPassword({ email: auth.user.email, password: current });
  if (check.error) {
    await rateLimitTake(RULES.passwordChange, auth.user.id, { failOpen: false });
    await audit({ actorId: auth.user.id, actorEmail: auth.user.email, action: 'auth.password_change_failed' });
    return { error: 'Votre mot de passe actuel est incorrect.' };
  }
  await rateLimitReset(RULES.passwordChange, auth.user.id);
  const { error } = await supabase.auth.updateUser({ password: next.data, data: { must_change_password: false } });
  if (error) return { error: 'Impossible de changer le mot de passe pour le moment.' };
  await supabase.auth.signOut({ scope: 'others' });
  await audit({ actorId: auth.user.id, actorEmail: auth.user.email, action: 'auth.password_changed', details: { via: 'account' } });
  return { error: null, done: true };
}

/** Déconnecte cet appareil ET tous les autres (si un téléphone est perdu, par exemple). */
export async function signOutEverywhere() {
  const user = await signOutThisAccount('global');
  if (user) await audit({ actorId: user.id, actorEmail: user.email, action: 'auth.signout_everywhere' });
  redirect('/login');
}
