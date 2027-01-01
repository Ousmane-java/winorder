'use server';

import { z } from 'zod';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { auditAccess } from '@/lib/audit';
import { parseLegalRow } from '@/lib/legal/types';
import { legalSheetGaps, mediatorComplete } from '@/lib/legal/completeness';
import { digitsOnly, isSingleLine, isValidEmail, isValidHttpsUrl, isValidPhone, isValidSiret, isValidVat, normalizeVat } from '@/lib/legal/validate';
import { fail, guard, invalidateSite, type ActionResult } from './shared';

const line = (max: number) => z.string().max(max).refine(isSingleLine, 'Pas de retour à la ligne.');
const optionalLocalized = z.object({ fr: z.string().max(12000), en: z.string().max(12000).optional() });

const schema = z.object({
  companyName: line(160),
  legalForm: line(80),
  siret: line(30),
  vatNumber: line(30),
  headOfficeAddress: line(300),
  phone: line(30),
  contactEmail: line(200),
  publicationDirector: line(120),
  mediatorName: line(160),
  mediatorAddress: line(300),
  mediatorWebsite: line(300),
  hostName: line(160),
  hostDetails: line(400),
  privacyEmail: line(200),
  cgvCustom: optionalLocalized,
  reviewConfirmed: z.boolean(),
  allergensConfirmed: z.boolean(),
});

export type LegalInput = z.infer<typeof schema>;

/** Retire les caractères de contrôle d'un texte multi-lignes (garde les retours à la ligne). */
const cleanMultiline = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();

/**
 * Enregistre la fiche légale du snack (gérant ou opérateur). Le serveur revalide TOUT :
 * SIRET (clé de Luhn), e-mails, téléphone, adresses web (https uniquement), TVA.
 * Rien n'est publié tant que le gérant n'a pas enregistré ; le site se met à jour tout de suite.
 */
export async function saveLegal(slug: string, input: LegalInput): Promise<ActionResult> {
  const g = await guard(slug, 'manager');
  if ('error' in g) return g.error;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Vérifiez les champs : un texte est trop long ou contient un retour à la ligne.');
  const v = parsed.data;

  const trimmed = {
    companyName: v.companyName.trim(),
    legalForm: v.legalForm.trim(),
    siret: digitsOnly(v.siret),
    vatNumber: v.vatNumber.trim() ? normalizeVat(v.vatNumber) : '',
    headOfficeAddress: v.headOfficeAddress.trim(),
    phone: v.phone.trim(),
    contactEmail: v.contactEmail.trim(),
    publicationDirector: v.publicationDirector.trim(),
    mediatorName: v.mediatorName.trim(),
    mediatorAddress: v.mediatorAddress.trim(),
    mediatorWebsite: v.mediatorWebsite.trim(),
    hostName: v.hostName.trim() || 'Winorder',
    hostDetails: v.hostDetails.trim(),
    privacyEmail: v.privacyEmail.trim(),
  };

  if (trimmed.siret && !isValidSiret(trimmed.siret)) return fail('Le SIRET n’est pas valide : 14 chiffres, avec une clé correcte. Vérifiez-le sur votre extrait Kbis ou sur l’avis de situation INSEE.');
  if (v.siret.trim() && digitsOnly(v.siret).length !== v.siret.replace(/[\s.-]/g, '').length) return fail('Le SIRET ne doit contenir que des chiffres (les espaces sont acceptés).');
  if (trimmed.vatNumber && !isValidVat(trimmed.vatNumber)) return fail('Le numéro de TVA intracommunautaire n’est pas valide (ex. FR12345678901).');
  if (trimmed.contactEmail && !isValidEmail(trimmed.contactEmail)) return fail('L’e-mail de contact n’est pas valide.');
  if (trimmed.privacyEmail && !isValidEmail(trimmed.privacyEmail)) return fail('L’e-mail pour les données personnelles n’est pas valide.');
  if (trimmed.phone && !isValidPhone(trimmed.phone)) return fail('Le numéro de téléphone n’est pas valide.');
  if (trimmed.mediatorWebsite && !isValidHttpsUrl(trimmed.mediatorWebsite)) return fail('Le site du médiateur doit commencer par https://.');

  const cgvCustom = { fr: cleanMultiline(v.cgvCustom.fr), ...(v.cgvCustom.en && cleanMultiline(v.cgvCustom.en) ? { en: cleanMultiline(v.cgvCustom.en) } : {}) };

  const admin = createSupabaseAdminClient();
  const tenantId = g.access.tenant.id;
  const { data: existingRow } = await admin.from('tenant_legal').select('*').eq('tenant_id', tenantId).maybeSingle();
  const existing = parseLegalRow(existingRow);

  // « Textes relus et validés » : seulement si la fiche est complète (sinon la confirmation n'aurait aucun sens)
  const candidate = { ...existing, ...trimmed, cgvCustom };
  if (v.reviewConfirmed) {
    const gaps = legalSheetGaps(candidate);
    if (gaps.missing.length > 0 || gaps.invalid.length > 0 || !mediatorComplete(candidate)) {
      return fail('Complétez d’abord la fiche (identité, SIRET, adresse, e-mail, directeur de la publication, médiateur) avant de confirmer que les textes sont validés.');
    }
  }

  // « Allergènes vérifiés » : impossible à cocher tant qu'un produit n'est pas renseigné
  if (v.allergensConfirmed && !existing.allergensConfirmedAt) {
    const { count } = await admin.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('allergens_declared', false);
    if (count) return fail(`${count} produit(s) sans allergènes renseignés : complétez-les dans « Carte » avant de confirmer.`);
  }

  const now = new Date().toISOString();
  const reviewAt = v.reviewConfirmed ? existing.reviewConfirmedAt ?? now : null;
  const allergensAt = v.allergensConfirmed ? existing.allergensConfirmedAt ?? now : null;

  const { error } = await admin.from('tenant_legal').upsert(
    {
      tenant_id: tenantId,
      company_name: trimmed.companyName,
      legal_form: trimmed.legalForm,
      siret: trimmed.siret,
      vat_number: trimmed.vatNumber,
      head_office_address: trimmed.headOfficeAddress,
      phone: trimmed.phone,
      contact_email: trimmed.contactEmail,
      publication_director: trimmed.publicationDirector,
      mediator_name: trimmed.mediatorName,
      mediator_address: trimmed.mediatorAddress,
      mediator_website: trimmed.mediatorWebsite,
      host_name: trimmed.hostName,
      host_details: trimmed.hostDetails,
      privacy_email: trimmed.privacyEmail,
      cgv_custom: cgvCustom,
      review_confirmed_at: reviewAt,
      allergens_confirmed_at: allergensAt,
      updated_at: now,
      updated_by: g.access.userId,
    },
    { onConflict: 'tenant_id' },
  );
  if (error) return fail('Enregistrement impossible.');

  // journal : quels champs ont changé (jamais leur contenu) et les confirmations
  const changed = (Object.keys(trimmed) as (keyof typeof trimmed)[]).filter((k) => trimmed[k] !== existing[k]);
  if (JSON.stringify(cgvCustom) !== JSON.stringify(existing.cgvCustom.en ? { fr: existing.cgvCustom.fr, en: existing.cgvCustom.en } : { fr: existing.cgvCustom.fr })) changed.push('cgvCustom' as never);
  await auditAccess(g.access, 'legal.saved', { changed });
  if ((reviewAt !== null) !== (existing.reviewConfirmedAt !== null)) await auditAccess(g.access, reviewAt ? 'legal.review_confirmed' : 'legal.review_unconfirmed');
  if ((allergensAt !== null) !== (existing.allergensConfirmedAt !== null)) await auditAccess(g.access, allergensAt ? 'legal.allergens_confirmed' : 'legal.allergens_unconfirmed');

  invalidateSite(slug);
  return { ok: true };
}
