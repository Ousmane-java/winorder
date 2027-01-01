'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { getAssurance, getCurrentUser, isMfaRequiredForUser } from '@/lib/auth';
import { RULES, clientIp, hashIdentity, rateLimitPeek, rateLimitTake, waitText } from '@/lib/rate-limit';
import { safeNext } from '@/lib/security/safe-redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const codeSchema = z.string().trim().regex(/^\d{6}$/, 'Le code a 6 chiffres.');
const factorSchema = z.string().uuid();

export type MfaState = { error: string | null };
export type EnrollStart = { ok: true; factorId: string; qr: string; secret: string } | { ok: false; error: string };
export type SimpleResult = { ok: true } | { ok: false; error: string };

const MAX_DEVICES = 3;

async function ipHash() {
  return hashIdentity(clientIp(await headers()));
}

/**
 * Début d'activation : crée un facteur « application » (non validé tant que le code n'a pas été saisi) et renvoie le QR code.
 * Un compte qui a DÉJÀ la double authentification doit être au niveau « code validé » pour en ajouter un second appareil.
 */
export async function startMfaEnrollment(): Promise<EnrollStart> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: 'Session expirée : reconnectez-vous.' };
  const a = await getAssurance();
  if (a.hasVerifiedFactor && a.level !== 'aal2') return { ok: false, error: 'Validez d’abord votre code de double authentification.' };
  if (a.factors.length >= MAX_DEVICES) return { ok: false, error: `Vous avez déjà ${MAX_DEVICES} appareils enregistrés : retires-en un d’abord.` };
  const gate = await rateLimitTake(RULES.mfaEnroll, user.id, { failOpen: false });
  if (!gate.ok) return { ok: false, error: `Trop d’essais. Réessayez dans ${waitText(gate.retryAfterSeconds)}.` };

  const supabase = await createSupabaseServerClient();
  // les activations abandonnées (QR affiché, jamais validé) sont nettoyées : une seule en cours à la fois
  const { data: list } = await supabase.auth.mfa.listFactors();
  for (const f of list?.all ?? []) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });

  const suffix = Math.random().toString(36).slice(2, 6);
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'Winorder', friendlyName: `Appareil ${a.factors.length + 1} · ${suffix}` });
  if (error || !data) return { ok: false, error: 'Impossible de préparer l’activation pour le moment.' };
  return { ok: true, factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** Fin d'activation : le code à 6 chiffres affiché par l'application valide le facteur et fait passer la session au niveau « code validé ». */
export async function confirmMfaEnrollment(factorId: string, code: string): Promise<SimpleResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: 'Session expirée : reconnectez-vous.' };
  const parsedCode = codeSchema.safeParse(code);
  if (!factorSchema.safeParse(factorId).success || !parsedCode.success) return { ok: false, error: 'Saisissez le code à 6 chiffres affiché par votre application.' };
  const gate = await rateLimitPeek(RULES.mfaVerify, user.id, { failOpen: false });
  if (!gate.ok) return { ok: false, error: `Trop de codes faux. Réessayez dans ${waitText(gate.retryAfterSeconds)}.` };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: parsedCode.data });
  if (error) {
    await rateLimitTake(RULES.mfaVerify, user.id, { failOpen: false });
    await audit({ actorId: user.id, actorEmail: user.email, action: 'auth.mfa_enroll_failed', ipHash: await ipHash() });
    return { ok: false, error: 'Ce code n’est pas bon. Vérifiez l’heure de votre téléphone et réessayez.' };
  }
  await audit({ actorId: user.id, actorEmail: user.email, action: 'auth.mfa_enrolled', ipHash: await ipHash() });
  return { ok: true };
}

/** Page « code de double authentification » (après le mot de passe). */
export async function verifyMfaChallenge(_prev: MfaState, formData: FormData): Promise<MfaState> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const next = safeNext(formData.get('next'));
  const parsedCode = codeSchema.safeParse(formData.get('code'));
  if (!parsedCode.success) return { error: 'Saisissez le code à 6 chiffres affiché par votre application.' };

  const a = await getAssurance();
  if (!a.hasVerifiedFactor) redirect(next);
  const wanted = String(formData.get('factorId') ?? '');
  const factor = a.factors.find((f) => f.id === wanted) ?? a.factors[0]!;

  const gate = await rateLimitPeek(RULES.mfaVerify, user.id, { failOpen: false });
  if (!gate.ok) return { error: `Trop de codes faux. Réessayez dans ${waitText(gate.retryAfterSeconds)}.` };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: parsedCode.data });
  if (error) {
    await rateLimitTake(RULES.mfaVerify, user.id, { failOpen: false });
    await audit({ actorId: user.id, actorEmail: user.email, action: 'auth.mfa_failed', ipHash: await ipHash() });
    return { error: 'Ce code n’est pas bon. Il change toutes les 30 secondes : attendez le suivant si besoin.' };
  }
  await audit({ actorId: user.id, actorEmail: user.email, action: 'auth.mfa_verified', ipHash: await ipHash() });
  redirect(next);
}

/**
 * Retire un appareil. Il faut être au niveau « code validé » (Supabase l'exige aussi). Si la double authentification est
 * OBLIGATOIRE pour ce compte, on ne peut pas retirer le dernier appareil (il faudrait en ajouter un autre avant).
 */
export async function removeMfaFactor(factorId: string): Promise<SimpleResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: 'Session expirée : reconnectez-vous.' };
  if (!factorSchema.safeParse(factorId).success) return { ok: false, error: 'Appareil inconnu.' };
  const a = await getAssurance();
  if (a.hasVerifiedFactor && a.level !== 'aal2') return { ok: false, error: 'Validez d’abord votre code de double authentification.' };
  if (!a.factors.some((f) => f.id === factorId)) return { ok: false, error: 'Appareil inconnu.' };
  if (a.factors.length <= 1 && (await isMfaRequiredForUser(user.id))) {
    return { ok: false, error: 'La double authentification est obligatoire pour votre compte : ajoutez un autre appareil avant de retirer celui-ci.' };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) return { ok: false, error: 'Impossible de retirer cet appareil pour le moment.' };
  await audit({ actorId: user.id, actorEmail: user.email, action: 'auth.mfa_removed', ipHash: await ipHash() });
  return { ok: true };
}
