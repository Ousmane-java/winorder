import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { fetchCatalog } from '@/lib/data/catalog';
import { parseLegalRow } from './types';
import { legalSheetGaps, mediatorComplete } from './completeness';
import { meatWithoutOrigin } from './meat';

export type LegalCheck = {
  id: string;
  label: string;
  level: 'blocking' | 'warning';
  ok: boolean;
  /** explication simple, avec ce qu'il reste à faire */
  hint: string;
  /** la même chose en quelques mots, quand un nombre est utile */
  short?: string;
  /** lien (relatif) pour corriger */
  href: string;
};

const list = (items: string[], max = 5) => (items.length > max ? `${items.slice(0, max).join(', ')} et ${items.length - max} autre(s)` : items.join(', '));

/**
 * Contrôles de conformité légale avant la mise en ligne d'un snack.
 * À brancher au registre de mise en ligne (src/lib/golive) : chaque élément est { id, label, level, ok, hint, href }.
 */
export async function legalChecks(tenantId: string): Promise<LegalCheck[]> {
  const admin = createSupabaseAdminClient();
  const { data: tenant } = await admin.from('tenants').select('slug').eq('id', tenantId).maybeSingle();
  if (!tenant) return [];
  const slug = tenant.slug;
  const legalHref = `/admin/${slug}/legal`;
  const catalogHref = `/admin/${slug}/catalog`;

  const [{ data: row }, catalog] = await Promise.all([
    admin.from('tenant_legal').select('*').eq('tenant_id', tenantId).maybeSingle(),
    fetchCatalog(admin, tenantId),
  ]);
  const legal = parseLegalRow(row);
  const checks: LegalCheck[] = [];

  const gaps = legalSheetGaps(legal);
  const sheetOk = gaps.missing.length === 0 && gaps.invalid.length === 0;
  checks.push({
    id: 'legal-sheet',
    label: 'Fiche légale du vendeur complète',
    level: 'blocking',
    ok: sheetOk,
    hint: sheetOk
      ? 'Raison sociale, SIRET, adresse, e-mail et directeur de la publication sont renseignés.'
      : `À compléter : ${list([...gaps.missing, ...gaps.invalid.map((f) => `${f} (invalide)`)])}. Ces informations sont obligatoires dans les mentions légales.`,
    href: legalHref,
  });

  const mediatorOk = mediatorComplete(legal);
  checks.push({
    id: 'legal-mediator',
    label: 'Médiateur de la consommation indiqué',
    level: 'blocking',
    ok: mediatorOk,
    hint: mediatorOk
      ? `Médiateur : ${legal.mediatorName}.`
      : 'Un commerçant qui vend à des particuliers doit indiquer un médiateur de la consommation (nom, et site internet ou adresse).',
    href: legalHref,
  });

  const undeclared = catalog.products.filter((p) => !p.allergensDeclared).map((p) => p.name.fr);
  const allergensOk = legal.allergensConfirmedAt !== null && undeclared.length === 0;
  checks.push({
    id: 'allergens-confirmed',
    label: 'Allergènes vérifiés sur tous les produits',
    level: 'blocking',
    ok: allergensOk,
    hint: allergensOk
      ? 'Tous les produits sont renseignés et le gérant a confirmé avoir vérifié les allergènes.'
      : undeclared.length > 0
        ? `${undeclared.length} produit(s) sans allergènes renseignés (${list(undeclared)}). Pour chacun, cochez les allergènes ou « aucun des 14 », puis confirmez dans la fiche légale.`
        : 'Vérifiez les allergènes de chaque produit, puis confirmez-le dans la fiche légale.',
    short: undeclared.length > 0 ? `${undeclared.length} produit${undeclared.length > 1 ? 's' : ''} sans allergènes` : undefined,
    href: allergensOk || undeclared.length > 0 ? catalogHref : legalHref,
  });

  const meat = meatWithoutOrigin(catalog);
  const missingMeat = [...meat.options.map((o) => o.name), ...meat.products];
  checks.push({
    id: 'meat-origin',
    label: 'Origine des viandes renseignée',
    level: 'warning',
    ok: missingMeat.length === 0,
    hint:
      missingMeat.length === 0
        ? 'L’origine est renseignée pour toutes les viandes.'
        : `L’origine des viandes doit être affichée, y compris à emporter. Manque : ${list(missingMeat)}.`,
    href: catalogHref,
  });

  const reviewed = legal.reviewConfirmedAt !== null;
  checks.push({
    id: 'legal-reviewed',
    label: 'Textes légaux relus et validés',
    level: 'warning',
    ok: reviewed,
    hint: reviewed
      ? 'Le gérant a confirmé avoir relu et validé les textes légaux.'
      : 'Les mentions légales, CGV et la politique de confidentialité sont des modèles : à faire relire avant la mise en ligne, puis à confirmer dans la fiche légale.',
    href: legalHref,
  });

  return checks;
}
