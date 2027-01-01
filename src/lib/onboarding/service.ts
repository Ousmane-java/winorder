import 'server-only';
import { randomBytes } from 'node:crypto';
import { audit } from '@/lib/audit';
import { runGoLiveChecks, summarizeGoLive } from '@/lib/golive';
import type { Db, GoLiveResult } from '@/lib/golive/types';
import { applySnackTemplate } from '@/lib/templates/snack';
import { DEFAULT_THEME, parseTheme } from '@/lib/theme';
import { FONT_PAIRS, isTemplateKey, TEMPLATES } from '@/lib/design/templates';
import type { Json } from '@/lib/supabase/database.types';
import { notifyManagerInvitation, notifyTenantStateChange } from './notify';
import { canTransition, cleanReason, isTenantState, MIN_REASON_LENGTH, type TenantState } from './states';
import {
  contactSchema,
  DEFAULT_HOURS,
  hoursSchema,
  identitySchema,
  managerSchema,
  nextStep,
  templateSchema,
  type WizardStep,
} from './wizard';

/**
 * Logique de création et de vie d'un snack, SANS contrôle de droits ni rafraîchissement du cache :
 * ce sont les Server Actions (console-onboarding.ts) qui vérifient que l'appelant est l'opérateur, puis appellent ces fonctions.
 * (Cela permet aussi de les tester directement.)
 */

export type Actor = { id: string | null; email: string | null };
export type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const json = (v: unknown) => v as unknown as NonNullable<Json>;
const firstIssue = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? 'Informations invalides.';

/** Textes de départ du site d'un nouveau snack (le gérant les personnalise ensuite). */
export function defaultContent(name: string) {
  return {
    hero: {
      eyebrow: { fr: 'Sur place ou à emporter', en: 'Eat in or takeaway' },
      title: { fr: `${name}\nCommandez en deux minutes.`, en: `${name}\nOrder in two minutes.` },
      subtitle: {
        fr: 'Composez votre commande, choisissez l’heure de retrait et suivez-la en direct.',
        en: 'Build your order, see the pickup time and follow it live.',
      },
    },
    engagementsTitle: { fr: 'Nos engagements', en: 'Our promises' },
    engagements: [
      { icon: 'flame', title: { fr: 'Préparé à la commande', en: 'Made to order' }, text: { fr: 'Chaque commande est lancée en cuisine au moment où elle est validée.', en: 'Every order goes to the kitchen the moment it is confirmed.' } },
      { icon: 'leaf', title: { fr: 'Des produits frais', en: 'Fresh ingredients' }, text: { fr: 'Des ingrédients choisis avec soin, préparés chaque jour.', en: 'Carefully chosen ingredients, prepared every day.' } },
      { icon: 'clock', title: { fr: 'Un retrait rapide', en: 'Fast pickup' }, text: { fr: 'Vous voyez l’heure de retrait avant de commander.', en: 'You see the pickup time before ordering.' } },
    ],
  };
}

/* ------------------------------------------------------------------ lecture */

export type OnboardingState = {
  currentStep: WizardStep | 'done';
  completed: string[];
  managerEmail: string | null;
  invitedAt: string | null;
  invitationCount: number;
  menuTemplate: 'snack' | 'empty' | null;
};

export async function getOnboarding(db: Db, tenantId: string): Promise<OnboardingState | null> {
  const { data } = await db.from('tenant_onboarding').select('*').eq('tenant_id', tenantId).maybeSingle();
  if (!data) return null;
  return {
    currentStep: data.current_step as OnboardingState['currentStep'],
    completed: data.completed_steps,
    managerEmail: data.manager_email,
    invitedAt: data.invited_at,
    invitationCount: data.invitation_count,
    menuTemplate: data.menu_template as OnboardingState['menuTemplate'],
  };
}

export type StatusHistoryRow = { id: string; from: string | null; to: string; reason: string | null; forced: boolean; actorEmail: string | null; at: string };

export async function loadStatusHistory(db: Db, tenantId: string, limit = 20): Promise<StatusHistoryRow[]> {
  const { data } = await db.from('tenant_status_history').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(limit);
  return (data ?? []).map((h) => ({ id: h.id, from: h.from_status, to: h.to_status, reason: h.reason, forced: h.forced, actorEmail: h.actor_email, at: h.created_at }));
}

/* ------------------------------------------------------------------ création (étape 1) */

export async function createDraftTenant(db: Db, actor: Actor, input: unknown): Promise<{ ok: true; slug: string; tenantId: string } | Fail> {
  const parsed = identitySchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { name, slug } = parsed.data;

  const { data: existing } = await db.from('tenants').select('id').eq('slug', slug).maybeSingle();
  if (existing) return fail('Cette adresse est déjà utilisée.');

  const { data: tenant, error } = await db
    .from('tenants')
    .insert({
      slug,
      name,
      status: 'draft',
      theme: json(DEFAULT_THEME),
      content: json(defaultContent(name)),
      opening_hours: json(DEFAULT_HOURS),
    })
    .select('id')
    .single();
  if (error || !tenant) return fail(error?.code === '23505' ? 'Cette adresse est déjà utilisée.' : 'Création impossible.');

  const { error: obError } = await db.from('tenant_onboarding').insert({ tenant_id: tenant.id, current_step: 'contact', completed_steps: ['identity'], created_by: actor.id });
  if (obError) {
    await db.from('tenants').delete().eq('id', tenant.id);
    return fail('Création impossible.');
  }
  await db.from('tenant_status_history').insert({ tenant_id: tenant.id, from_status: null, to_status: 'draft', reason: 'Création du restaurant', actor_id: actor.id, actor_email: actor.email });
  await audit({ actorId: actor.id, actorEmail: actor.email, tenantId: tenant.id, tenantSlug: slug, action: 'tenant.created', details: { name, via: 'wizard' } });
  return { ok: true, slug, tenantId: tenant.id };
}

/* ------------------------------------------------------------------ étapes suivantes */

/** Efface la carte d'un snack (utilisé si l'application du modèle échoue en route : jamais de carte à moitié créée). */
async function clearCatalog(db: Db, tenantId: string) {
  await db.from('categories').delete().eq('tenant_id', tenantId);
  await db.from('option_groups').delete().eq('tenant_id', tenantId);
}

export type StepResult = { ok: true; warning?: string; next: WizardStep | 'done' } | Fail;

export async function saveOnboardingStep(db: Db, actor: Actor, slug: string, step: WizardStep, input: unknown): Promise<StepResult> {
  const { data: tenant } = await db.from('tenants').select('*').eq('slug', slug).maybeSingle();
  if (!tenant) return fail('Restaurant introuvable.');
  if (tenant.status !== 'draft' && tenant.status !== 'configuring') {
    return fail('La création est terminée : modifiez ce restaurant depuis sa fiche et son espace de configuration.');
  }
  let warning: string | undefined;

  if (step === 'identity') {
    const parsed = identitySchema.pick({ name: true }).safeParse(input);
    if (!parsed.success) return fail(firstIssue(parsed.error));
    await db.from('tenants').update({ name: parsed.data.name }).eq('id', tenant.id);
  } else if (step === 'contact') {
    const parsed = contactSchema.safeParse(input);
    if (!parsed.success) return fail(firstIssue(parsed.error));
    const v = parsed.data;
    const { error } = await db
      .from('tenants')
      .update({ phone: v.phone || null, address: v.address || null, instagram: v.instagram || null, maps_url: v.mapsUrl || null, default_locale: v.defaultLocale, timezone: v.timezone })
      .eq('id', tenant.id);
    if (error) return fail('Enregistrement impossible.');
  } else if (step === 'template') {
    const parsed = templateSchema.safeParse(input);
    if (!parsed.success) return fail(firstIssue(parsed.error));
    const { menuTemplate, themeTemplate } = parsed.data;
    if (menuTemplate === 'snack') {
      const { count } = await db.from('categories').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id);
      const { count: prodCount } = await db.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id);
      if ((count ?? 0) > 0 || (prodCount ?? 0) > 0) {
        warning = 'La carte contient déjà des produits : le modèle n’a pas été appliqué une seconde fois.';
      } else {
        try {
          await applySnackTemplate(db, tenant.id);
        } catch {
          await clearCatalog(db, tenant.id);
          return fail('Le modèle de carte n’a pas pu être appliqué : rien n’a été créé, réessayez.');
        }
      }
    }
    // le gabarit vient avec ses polices, comme quand on le choisit dans « Mon site »
    const pair = isTemplateKey(themeTemplate) ? FONT_PAIRS.find((f) => f.key === TEMPLATES[themeTemplate].fontPairs[0]) : undefined;
    const theme = pair ? { ...parseTheme(tenant.theme), fonts: { heading: pair.heading, body: pair.body }, headingUpper: pair.upper } : null;
    await db.from('tenants').update({ theme_template: themeTemplate, ...(theme ? { theme: json(theme) } : {}) }).eq('id', tenant.id);
    await db.from('tenant_onboarding').update({ menu_template: menuTemplate }).eq('tenant_id', tenant.id);
  } else if (step === 'hours') {
    const parsed = hoursSchema.safeParse(input);
    if (!parsed.success) return fail(firstIssue(parsed.error));
    const v = parsed.data;
    const { error } = await db
      .from('tenants')
      .update({
        opening_hours: json(v.openingHours),
        accept_takeaway: v.acceptTakeaway,
        accept_dine_in: v.acceptDineIn,
        pay_counter_enabled: v.payCounterEnabled,
        pay_online_enabled: v.payOnlineEnabled,
        prep_minutes: v.prepMinutes,
      })
      .eq('id', tenant.id);
    if (error) return fail('Enregistrement impossible.');
  } else if (step === 'manager') {
    // l'invitation elle-même passe par inviteManager ; ici on enregistre seulement que l'étape est faite (gérant rattaché)
    const { count } = await db.from('tenant_members').select('user_id', { count: 'exact', head: true }).eq('tenant_id', tenant.id).eq('role', 'manager');
    if ((count ?? 0) === 0) return fail('Invitez d’abord le gérant : aucun compte n’est rattaché à ce restaurant.');
  } else if (step === 'review') {
    if (tenant.status === 'draft') {
      const moved = await transitionTenant(db, actor, { slug, to: 'configuring', reason: 'Création terminée' });
      if (!moved.ok) return moved;
    }
  }

  const { data: ob } = await db.from('tenant_onboarding').select('completed_steps').eq('tenant_id', tenant.id).maybeSingle();
  const completed = Array.from(new Set([...(ob?.completed_steps ?? []), step]));
  const next = step === 'review' ? 'done' : nextStep(step);
  const row = { completed_steps: completed, current_step: next };
  if (ob) await db.from('tenant_onboarding').update(row).eq('tenant_id', tenant.id);
  else await db.from('tenant_onboarding').insert({ tenant_id: tenant.id, created_by: actor.id, ...row });
  await audit({ actorId: actor.id, actorEmail: actor.email, tenantId: tenant.id, tenantSlug: slug, action: 'tenant.onboarding_step', details: { step } });
  return { ok: true, next, ...(warning ? { warning } : {}) };
}

/* ------------------------------------------------------------------ gérant principal */

async function findUserByEmail(db: Db, email: string): Promise<string | null> {
  for (let page = 1; page <= 10; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 1000) break;
  }
  return null;
}

export const INVITATION_MINUTES = 60;

export type InviteResult = { ok: true; email: string; existingAccount: boolean; link: string | null; emailed: boolean } | Fail;

/**
 * Invite le gérant principal : crée son compte avec un mot de passe aléatoire que PERSONNE ne connaît,
 * le rattache au snack, et fabrique un lien à usage unique (valable 1 h) pour qu'il choisisse son propre mot de passe.
 * Aucun mot de passe durable n'est jamais affiché ni enregistré.
 */
export async function inviteManager(db: Db, actor: Actor, slug: string, input: unknown, siteUrl: string): Promise<InviteResult> {
  const parsed = managerSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { email } = parsed.data;
  const { data: tenant } = await db.from('tenants').select('id, name, slug, status').eq('slug', slug).maybeSingle();
  if (!tenant) return fail('Restaurant introuvable.');
  if (tenant.status === 'archived') return fail('Ce restaurant est archivé.');

  let userId: string | null = null;
  let created = false;
  const res = await db.auth.admin.createUser({
    email,
    password: randomBytes(32).toString('base64url'),
    email_confirm: true,
    user_metadata: { must_change_password: true },
  });
  if (res.data.user) {
    userId = res.data.user.id;
    created = true;
  } else {
    userId = await findUserByEmail(db, email);
  }
  if (!userId) return fail('Impossible de créer ou retrouver ce compte.');

  const { error } = await db.from('tenant_members').upsert({ tenant_id: tenant.id, user_id: userId, role: 'manager' }, { onConflict: 'tenant_id,user_id' });
  if (error) return fail('Impossible de rattacher ce compte au restaurant.');

  let link: string | null = null;
  if (created) {
    const gen = await db.auth.admin.generateLink({ type: 'recovery', email });
    const hashed = gen.data?.properties?.hashed_token;
    if (!hashed) return fail('Le compte est créé mais le lien d’invitation n’a pas pu être fabriqué : utilisez « Renvoyer l’invitation ».');
    link = `${siteUrl.replace(/\/$/, '')}/auth/confirm?token_hash=${encodeURIComponent(hashed)}&type=recovery`;
  }

  const { data: ob } = await db.from('tenant_onboarding').select('invitation_count, completed_steps').eq('tenant_id', tenant.id).maybeSingle();
  const row = { manager_email: email, invited_at: new Date().toISOString(), invitation_count: (ob?.invitation_count ?? 0) + 1, completed_steps: Array.from(new Set([...(ob?.completed_steps ?? []), 'manager'])) };
  if (ob) await db.from('tenant_onboarding').update(row).eq('tenant_id', tenant.id);
  else await db.from('tenant_onboarding').insert({ tenant_id: tenant.id, created_by: actor.id, ...row });

  const mail = await notifyManagerInvitation({ to: email, tenantId: tenant.id, tenantName: tenant.name, tenantSlug: tenant.slug, link, existingAccount: !created, expiresInMinutes: INVITATION_MINUTES });
  // jamais le lien ni un mot de passe dans le journal d'audit
  await audit({ actorId: actor.id, actorEmail: actor.email, tenantId: tenant.id, tenantSlug: tenant.slug, action: 'tenant.manager_invited', details: { email, existingAccount: !created } });
  return { ok: true, email, existingAccount: !created, link, emailed: mail.sent };
}

/** Renvoie une invitation : nouveau lien à usage unique pour un gérant qui n'a pas encore choisi son mot de passe. */
export async function resendManagerInvitation(db: Db, actor: Actor, slug: string, siteUrl: string): Promise<InviteResult> {
  const { data: tenant } = await db.from('tenants').select('id, name, slug').eq('slug', slug).maybeSingle();
  if (!tenant) return fail('Restaurant introuvable.');
  const { data: ob } = await db.from('tenant_onboarding').select('manager_email, invitation_count').eq('tenant_id', tenant.id).maybeSingle();
  const email = ob?.manager_email;
  if (!email) return fail('Aucune invitation à renvoyer : invitez d’abord un gérant.');
  const userId = await findUserByEmail(db, email);
  if (!userId) return fail('Le compte du gérant n’existe plus : invitez-le à nouveau.');
  const { data: user } = await db.auth.admin.getUserById(userId);
  if (user.user?.last_sign_in_at) return fail('Ce gérant s’est déjà connecté : il peut utiliser « Mot de passe oublié ? » sur la page de connexion.');
  const gen = await db.auth.admin.generateLink({ type: 'recovery', email });
  const hashed = gen.data?.properties?.hashed_token;
  if (!hashed) return fail('Impossible de fabriquer un nouveau lien.');
  const link = `${siteUrl.replace(/\/$/, '')}/auth/confirm?token_hash=${encodeURIComponent(hashed)}&type=recovery`;
  await db.from('tenant_onboarding').update({ invited_at: new Date().toISOString(), invitation_count: (ob?.invitation_count ?? 0) + 1 }).eq('tenant_id', tenant.id);
  const mail = await notifyManagerInvitation({ to: email, tenantId: tenant.id, tenantName: tenant.name, tenantSlug: tenant.slug, link, existingAccount: false, expiresInMinutes: INVITATION_MINUTES });
  await audit({ actorId: actor.id, actorEmail: actor.email, tenantId: tenant.id, tenantSlug: tenant.slug, action: 'tenant.manager_invitation_resent', details: { email } });
  return { ok: true, email, existingAccount: false, link, emailed: mail.sent };
}

/* ------------------------------------------------------------------ changement d'état */

export type TransitionResult = { ok: true; from: TenantState; to: TenantState; forced: boolean } | (Fail & { blockers?: GoLiveResult[] });

/**
 * Change l'état d'un snack selon les transitions autorisées (states.ts).
 *  - raison obligatoire pour pause, suspension, archivage, et pour tout forçage ;
 *  - « prêt à vérifier » exige zéro point bloquant ; « en ligne » aussi, sauf forçage explicite avec raison ;
 *  - tout est écrit dans l'historique et le journal d'audit.
 */
export async function transitionTenant(
  db: Db,
  actor: Actor,
  input: { slug: string; to: string; reason?: unknown; force?: boolean },
): Promise<TransitionResult> {
  const { data: tenant } = await db.from('tenants').select('id, slug, name, status').eq('slug', input.slug).maybeSingle();
  if (!tenant) return fail('Restaurant introuvable.');
  const verdict = canTransition(tenant.status, input.to);
  if (!verdict.ok) return fail(verdict.error);
  const to = input.to as TenantState;
  const from = tenant.status as TenantState;

  const wantsForce = Boolean(input.force) && to === 'live';
  const reason = cleanReason(input.reason, verdict.needsReason || wantsForce);
  if (!reason.ok) return fail(wantsForce && !verdict.needsReason ? `Pour publier malgré les points bloquants, indiquez la raison (au moins ${MIN_REASON_LENGTH} caractères).` : reason.error);

  let forced = false;
  if (verdict.checksRequired) {
    let results = await runGoLiveChecks(db, tenant.id);
    // Reprise après une pause : un produit ajouté depuis sans allergènes renseignés ne doit pas empêcher de rouvrir en plein
    // service (le site l'affiche « non renseigné »). La première mise en ligne, elle, l'exige.
    if (from === 'paused') {
      const { data: legal } = await db.from('tenant_legal').select('allergens_confirmed_at').eq('tenant_id', tenant.id).maybeSingle();
      if (legal?.allergens_confirmed_at) results = results.filter((r) => r.key !== 'allergens-confirmed');
    }
    const summary = summarizeGoLive(results);
    if (!summary.ready) {
      if (to === 'pending_review' || !wantsForce) {
        return { ok: false, error: `Ce restaurant n’est pas prêt : ${summary.blockers.map((b) => `${b.label} (${b.detail})`).join(' · ')}`, blockers: summary.blockers };
      }
      forced = true;
    }
  }

  const { data: updated, error } = await db
    .from('tenants')
    .update({ status: to, status_reason: reason.reason, status_changed_at: new Date().toISOString() })
    .eq('id', tenant.id)
    .eq('status', from) // si quelqu'un d'autre l'a changé entre-temps, on n'écrase rien
    .select('id');
  if (error) return fail('Enregistrement impossible.');
  if (!updated || updated.length === 0) return fail('L’état de ce restaurant vient de changer : rechargez la page.');

  await db.from('tenant_status_history').insert({ tenant_id: tenant.id, from_status: from, to_status: to, reason: reason.reason, forced, actor_id: actor.id, actor_email: actor.email });
  await audit({ actorId: actor.id, actorEmail: actor.email, tenantId: tenant.id, tenantSlug: tenant.slug, action: 'tenant.status', details: { from, to, reason: reason.reason, forced } });

  if (to === 'live' || to === 'paused' || to === 'suspended') {
    const { data: members } = await db.from('tenant_members').select('user_id').eq('tenant_id', tenant.id).eq('role', 'manager');
    const emails: string[] = [];
    for (const m of members ?? []) {
      const { data } = await db.auth.admin.getUserById(m.user_id);
      if (data.user?.email) emails.push(data.user.email);
    }
    await notifyTenantStateChange({ tenantName: tenant.name, tenantSlug: tenant.slug, from, to, managers: emails });
  }
  return { ok: true, from, to, forced };
}

export { isTenantState };
