import 'server-only';
import { audit } from '@/lib/audit';
import type { Db } from '@/lib/golive/types';
import type { Json } from '@/lib/supabase/database.types';
import { MAX_CSV_BYTES } from './csv';
import { nameKey, parseMenuCsv, type ImportIssue, type ImportMenu, type ImportSummary } from './menu';

/**
 * Import de la carte : validation complète, aperçu (mode « sec »), puis écriture TOUT OU RIEN
 * (une seule transaction côté base : la fonction `import_menu_catalog`). Aucun contrôle de droits ici : l'action serveur s'en charge.
 */

export type ImportMode = 'append' | 'replace';
type Actor = { id: string | null; email: string | null };

export type ImportOutcome =
  | { ok: true; dryRun: boolean; summary: ImportSummary; issues: ImportIssue[]; created?: { categories: number; products: number; groups: number; options: number } }
  | { ok: false; error: string; issues: ImportIssue[]; summary?: ImportSummary };

type Jsonb = Record<string, unknown>;
type Existing = { categories: Map<string, Jsonb>; groups: Map<string, Jsonb> };

/**
 * Format envoyé à la fonction SQL : les clés relient produits, catégories et groupes.
 * Pour une catégorie ou un groupe qui existe déjà chez le snack, on reprend SON nom exact (la fonction retrouve l'existant
 * par son nom) et, pour un groupe, on n'envoie aucune option : il est réutilisé tel quel. Un groupe existant seulement
 * cité par les choix d'un produit est ajouté sous forme d'une référence vide.
 */
export function toPayload(menu: ImportMenu, existing: Existing = { categories: new Map(), groups: new Map() }) {
  const groups = menu.groups.map((g) => {
    const hit = existing.groups.get(g.key);
    return hit ? { key: g.key, name: hit, min: g.min, max: g.max, free: g.free, repeat: g.repeat, options: [] } : { key: g.key, name: g.name, min: g.min, max: g.max, free: g.free, repeat: g.repeat, options: g.options };
  });
  const inFile = new Set(menu.groups.map((g) => g.key));
  const referenced = new Set(menu.products.flatMap((p) => p.links.map((l) => l.group_key)));
  for (const key of referenced) {
    const hit = existing.groups.get(key);
    if (!inFile.has(key) && hit) groups.push({ key, name: hit, min: 0, max: 1, free: 0, repeat: false, options: [] });
  }
  return {
    categories: menu.categories.map((c) => ({ key: c.key, name: existing.categories.get(c.key) ?? c.name, upsell_mode: c.upsell_mode })),
    groups,
    products: menu.products,
  };
}

async function existingRows(db: Db, tenantId: string): Promise<Existing> {
  const [cats, grps] = await Promise.all([db.from('categories').select('name').eq('tenant_id', tenantId), db.from('option_groups').select('name').eq('tenant_id', tenantId)]);
  const toMap = (rows: { name: unknown }[] | null) => {
    const m = new Map<string, Jsonb>();
    for (const r of rows ?? []) {
      const name = (r.name ?? {}) as Jsonb;
      const key = nameKey(typeof name.fr === 'string' ? name.fr : '');
      if (key && !m.has(key)) m.set(key, name);
    }
    return m;
  };
  return { categories: toMap(cats.data), groups: toMap(grps.data) };
}

export async function importMenu(
  db: Db,
  actor: Actor,
  input: { slug: string; csv: string; mode: ImportMode; dryRun: boolean; fileName?: string },
): Promise<ImportOutcome> {
  if (typeof input.csv !== 'string' || new TextEncoder().encode(input.csv).length > MAX_CSV_BYTES) {
    return { ok: false, error: `Fichier trop lourd (${MAX_CSV_BYTES / 1024 / 1024} Mo maximum).`, issues: [] };
  }
  const { data: tenant } = await db.from('tenants').select('id, slug, status').eq('slug', input.slug).maybeSingle();
  if (!tenant) return { ok: false, error: 'Restaurant introuvable.', issues: [] };
  if (tenant.status === 'archived') return { ok: false, error: 'Ce restaurant est archivé.', issues: [] };
  if (input.mode === 'replace' && tenant.status === 'live') {
    return { ok: false, error: 'Remplacer la carte d’un restaurant en ligne est refusé : mettez-le d’abord en pause, ou choisissez « Ajouter à la carte ».', issues: [] };
  }

  // en « remplacer », les noms existants n'existent plus : on valide comme pour une carte vide
  const existing: Existing = input.mode === 'replace' ? { categories: new Map(), groups: new Map() } : await existingRows(db, tenant.id);
  const parsed = parseMenuCsv(input.csv, { categories: [...existing.categories.keys()], groups: [...existing.groups.keys()] });
  if (!parsed.ok) return { ok: false, error: 'Le fichier contient des erreurs : rien n’a été importé.', issues: parsed.issues, summary: parsed.summary };
  if (input.dryRun) return { ok: true, dryRun: true, summary: parsed.summary, issues: parsed.issues };

  const { data, error } = await db.rpc('import_menu_catalog', { p_tenant: tenant.id, p_payload: toPayload(parsed.menu, existing) as unknown as NonNullable<Json>, p_replace: input.mode === 'replace' });
  if (error || !data) {
    const msg = error?.message ?? '';
    const known: Record<string, string> = {
      replace_refused_orders: 'Cette carte a déjà servi à prendre des commandes : elle ne peut pas être remplacée. Choisissez « Ajouter à la carte ».',
      too_many_products: 'Trop de produits dans le fichier.',
      tenant_not_found: 'Restaurant introuvable.',
    };
    const hit = Object.keys(known).find((k) => msg.includes(k));
    if (!hit) console.error('import_menu_catalog failed', msg);
    return { ok: false, error: hit ? known[hit]! : 'L’import a échoué : rien n’a été enregistré. Vérifiez le fichier ou réessayez.', issues: parsed.issues, summary: parsed.summary };
  }
  const created = data as { categories: number; products: number; groups: number; options: number };
  await db.from('menu_imports').insert({
    tenant_id: tenant.id,
    actor_id: actor.id,
    actor_email: actor.email,
    mode: input.mode,
    file_name: input.fileName ? input.fileName.slice(0, 120) : null,
    file_bytes: new TextEncoder().encode(input.csv).length,
    categories: created.categories,
    products: created.products,
    groups: created.groups,
    options: created.options,
  });
  await audit({ actorId: actor.id, actorEmail: actor.email, tenantId: tenant.id, tenantSlug: tenant.slug, action: 'menu.imported', details: { mode: input.mode, ...created } });
  return { ok: true, dryRun: false, summary: parsed.summary, issues: parsed.issues, created };
}
