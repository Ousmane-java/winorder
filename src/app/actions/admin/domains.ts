'use server';

import { z } from 'zod';
import { auditAccess } from '@/lib/audit';
import { getDomainConfig, platformDomains } from '@/lib/domains/config';
import type { DnsReport } from '@/lib/domains/dns';
import { hostingRemove } from '@/lib/domains/hosting';
import { invalidateHostCache } from '@/lib/domains/lookup';
import { normalizeDomain } from '@/lib/domains/normalize';
import { MAX_CUSTOM_DOMAINS } from '@/lib/domains/store';
import { verifyDomainRow } from '@/lib/domains/verify';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { fail, guard, invalidateSite, type ActionResult } from './shared';

const idSchema = z.string().uuid();

/** Ajoute un domaine personnalisé (« en attente ») : le gérant reçoit ensuite les enregistrements DNS à créer. */
export async function addDomain(slug: string, input: string): Promise<ActionResult<{ id: string; domain: string }>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const norm = normalizeDomain(String(input ?? ''), { platformDomains: platformDomains(getDomainConfig()) });
  if (!norm.ok) return fail(norm.message);

  const admin = createSupabaseAdminClient();
  const tenantId = g.access.tenant.id;
  const { data: mine } = await admin.from('tenant_domains').select('id, domain, kind').eq('tenant_id', tenantId);
  if ((mine ?? []).some((d) => d.domain === norm.domain)) return fail('Vous avez déjà ajouté ce domaine.');
  if ((mine ?? []).filter((d) => d.kind === 'custom').length >= MAX_CUSTOM_DOMAINS) return fail(`Vous pouvez relier jusqu’à ${MAX_CUSTOM_DOMAINS} domaines. Supprimez-en un avant d’en ajouter un autre.`);

  // un domaine déjà VÉRIFIÉ chez un autre snack est refusé ; une simple demande en attente ne bloque personne
  const { data: taken } = await admin.from('tenant_domains').select('id').eq('domain', norm.domain).eq('status', 'verified').maybeSingle();
  if (taken) return fail('Ce domaine est déjà utilisé par un autre restaurant.');

  const { data, error } = await admin.from('tenant_domains').insert({ tenant_id: tenantId, domain: norm.domain, kind: 'custom' }).select('id').single();
  if (error || !data) return fail('Ajout impossible pour le moment.');
  await auditAccess(g.access, 'domain.added', { domain: norm.domain });
  return { ok: true, id: data.id, domain: norm.domain };
}

export type CheckDomainResult = {
  verified: boolean;
  status: 'pending' | 'verified' | 'error';
  report: DnsReport;
  hostingMessage: string | null;
};

/** « Vérifier maintenant » : relit le DNS pour de vrai, puis (si tout est bon) active le domaine. */
export async function checkDomain(slug: string, id: string): Promise<ActionResult<CheckDomainResult>> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Domaine invalide.');
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin.from('tenant_domains').select('*').eq('id', id).eq('tenant_id', g.access.tenant.id).maybeSingle();
  if (!row) return fail('Domaine introuvable.');
  if (row.kind !== 'custom') return fail('Cette adresse est gérée par Winorder : rien à vérifier.');

  try {
    const outcome = await verifyDomainRow(row);
    if (outcome.throttled) return fail(`Patientez ${outcome.retryInSeconds} seconde${outcome.retryInSeconds > 1 ? 's' : ''} avant de relancer la vérification.`);
    await auditAccess(g.access, 'domain.checked', { domain: row.domain, verified: outcome.verified, txt: outcome.report.txt.state, routing: outcome.report.routing.state });
    invalidateSite(slug);
    return { ok: true, verified: outcome.verified, status: outcome.status, report: outcome.report, hostingMessage: outcome.hosting?.message ?? null };
  } catch (e) {
    console.error('checkDomain', e instanceof Error ? e.message : e);
    return fail('La vérification n’a pas pu aboutir. Réessayez dans un instant.');
  }
}

/** Retire un domaine personnalisé (et le retire de l'hébergeur). L'adresse générique du snack ne peut pas être supprimée. */
export async function removeDomain(slug: string, id: string): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Domaine invalide.');
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin.from('tenant_domains').select('*').eq('id', id).eq('tenant_id', g.access.tenant.id).maybeSingle();
  if (!row) return fail('Domaine introuvable.');
  if (row.kind !== 'custom') return fail('L’adresse automatique de votre restaurant ne peut pas être supprimée.');

  await hostingRemove(row.domain); // au mieux : l'opérateur peut finir à la main (visible dans la console)
  const { error } = await admin.from('tenant_domains').delete().eq('id', id).eq('tenant_id', g.access.tenant.id);
  if (error) return fail('Suppression impossible pour le moment.');

  if (row.is_primary) {
    const { data: next } = await admin.from('tenant_domains').select('id').eq('tenant_id', g.access.tenant.id).eq('kind', 'custom').eq('status', 'verified').order('verified_at').limit(1).maybeSingle();
    if (next) await admin.from('tenant_domains').update({ is_primary: true }).eq('id', next.id);
  }
  invalidateHostCache(row.domain);
  await auditAccess(g.access, 'domain.removed', { domain: row.domain });
  invalidateSite(slug);
  return { ok: true };
}

/** Choisit le domaine « principal » (celui des liens partagés, du QR code et de la balise canonique). */
export async function setPrimaryDomain(slug: string, id: string): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  if (!idSchema.safeParse(id).success) return fail('Domaine invalide.');
  const admin = createSupabaseAdminClient();
  const tenantId = g.access.tenant.id;
  const { data: row } = await admin.from('tenant_domains').select('id, domain, kind, status').eq('id', id).eq('tenant_id', tenantId).maybeSingle();
  if (!row || row.kind !== 'custom') return fail('Domaine introuvable.');
  if (row.status !== 'verified') return fail('Vérifiez d’abord ce domaine : seul un domaine actif peut devenir le principal.');
  // l'index d'unicité n'autorise qu'un principal : on retire l'ancien avant de poser le nouveau
  await admin.from('tenant_domains').update({ is_primary: false }).eq('tenant_id', tenantId).eq('is_primary', true);
  const { error } = await admin.from('tenant_domains').update({ is_primary: true }).eq('id', id);
  if (error) return fail('Enregistrement impossible.');
  await auditAccess(g.access, 'domain.primary_set', { domain: row.domain });
  invalidateSite(slug);
  return { ok: true };
}
