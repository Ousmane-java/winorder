'use server';

import { updateTag } from 'next/cache';
import { z } from 'zod';
import { assertOperator } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { importMenu, type ImportMode, type ImportOutcome } from '@/lib/import/apply';
import { MAX_CSV_BYTES } from '@/lib/import/csv';
import {
  createDraftTenant,
  inviteManager,
  resendManagerInvitation,
  saveOnboardingStep,
  transitionTenant,
  type Actor,
  type InviteResult,
  type StepResult,
  type TransitionResult,
} from '@/lib/onboarding/service';
import { validateSlug } from '@/lib/onboarding/slug';
import { isWizardStep } from '@/lib/onboarding/wizard';
import { runGoLiveChecks } from '@/lib/golive';
import type { GoLiveResult } from '@/lib/golive/types';

/**
 * Actions de la console pour créer et faire vivre un snack. RÉSERVÉES à l'opérateur : chacune vérifie le droit AVANT tout,
 * puis délègue à la logique testée (src/lib/onboarding, src/lib/import) et rafraîchit le cache du site public.
 */

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const admin = () => createSupabaseAdminClient();
const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3210';
const slugSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/);

async function operator(): Promise<Actor | null> {
  try {
    const user = await assertOperator();
    return { id: user.id, email: user.email ?? null };
  } catch {
    return null;
  }
}

const refresh = (slug?: string) => {
  updateTag('tenants');
  if (slug) updateTag(`tenant:${slug}`);
};

/** L'adresse est-elle libre et autorisée ? (vérifiée en direct pendant la saisie) */
export async function checkSlugAvailability(slug: string): Promise<{ ok: true } | Fail> {
  if (!(await operator())) return fail('Action non autorisée.');
  const v = validateSlug(slug);
  if (!v.ok) return fail(v.error);
  const { data } = await admin().from('tenants').select('id').eq('slug', v.slug).maybeSingle();
  return data ? fail('Cette adresse est déjà utilisée.') : { ok: true };
}

export async function startSnack(input: { name: string; slug: string }): Promise<{ ok: true; slug: string } | Fail> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  const res = await createDraftTenant(admin(), op, input);
  if (!res.ok) return res;
  refresh();
  return { ok: true, slug: res.slug };
}

export async function saveSnackStep(slug: string, step: string, input: unknown): Promise<StepResult> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!slugSchema.safeParse(slug).success || !isWizardStep(step)) return fail('Requête invalide.');
  const res = await saveOnboardingStep(admin(), op, slug, step, input);
  if (res.ok) refresh(slug);
  return res;
}

export async function inviteSnackManager(slug: string, input: { email: string }): Promise<InviteResult> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!slugSchema.safeParse(slug).success) return fail('Requête invalide.');
  const res = await inviteManager(admin(), op, slug, input, siteUrl());
  if (res.ok) refresh(slug);
  return res;
}

export async function resendSnackManagerInvitation(slug: string): Promise<InviteResult> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!slugSchema.safeParse(slug).success) return fail('Requête invalide.');
  return resendManagerInvitation(admin(), op, slug, siteUrl());
}

/** Change l'état d'un snack (brouillon → … → en ligne → pause/suspendu/archivé). La raison et le forçage sont contrôlés côté serveur. */
export async function changeTenantState(slug: string, to: string, options: { reason?: string; force?: boolean } = {}): Promise<TransitionResult> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!slugSchema.safeParse(slug).success) return fail('Requête invalide.');
  const res = await transitionTenant(admin(), op, { slug, to, reason: options.reason, force: options.force });
  if (res.ok) refresh(slug);
  return res;
}

export type ImportActionResult = ImportOutcome | Fail;

async function runImport(slug: string, csv: string, mode: string, dryRun: boolean, fileName?: string): Promise<ImportActionResult> {
  const op = await operator();
  if (!op) return fail('Action non autorisée.');
  if (!slugSchema.safeParse(slug).success || (mode !== 'append' && mode !== 'replace') || typeof csv !== 'string') return fail('Requête invalide.');
  if (csv.length > MAX_CSV_BYTES) return fail('Fichier trop lourd.');
  const res = await importMenu(admin(), op, { slug, csv, mode: mode as ImportMode, dryRun, fileName });
  if (res.ok && !dryRun) refresh(slug);
  return res;
}

/** Aperçu : valide tout le fichier et montre ce qui serait importé, sans rien écrire. */
export async function previewMenuImport(slug: string, csv: string, mode: string): Promise<ImportActionResult> {
  return runImport(slug, csv, mode, true);
}

/** Import réel, tout ou rien. */
export async function runMenuImport(slug: string, csv: string, mode: string, fileName?: string): Promise<ImportActionResult> {
  return runImport(slug, csv, mode, false, fileName);
}

/** Résultat des contrôles de mise en ligne d'un snack (pour l'étape « vérification » de l'assistant). */
export async function getGoLiveResults(slug: string): Promise<{ ok: true; results: GoLiveResult[] } | Fail> {
  if (!(await operator())) return fail('Action non autorisée.');
  if (!slugSchema.safeParse(slug).success) return fail('Requête invalide.');
  const { data } = await admin().from('tenants').select('id').eq('slug', slug).maybeSingle();
  if (!data) return fail('Restaurant introuvable.');
  return { ok: true, results: await runGoLiveChecks(admin(), data.id) };
}
