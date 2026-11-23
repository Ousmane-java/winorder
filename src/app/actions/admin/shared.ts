import 'server-only';
import { updateTag } from 'next/cache';
import { assertAccess, type Access, type Role } from '@/lib/auth';

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** Vérifie les droits ; renvoie l'accès ou un résultat d'échec prêt à retourner. */
export async function guard(slug: string, min: Role): Promise<{ access: Access } | { error: { ok: false; error: string } }> {
  try {
    return { access: await assertAccess(slug, min) };
  } catch {
    return { error: fail('Action non autorisée.') };
  }
}

/** Les changements du catalogue, du site ou des réglages doivent apparaître tout de suite sur le site public. */
export function invalidateSite(slug: string) {
  updateTag(`tenant:${slug}`);
  updateTag('tenants');
}

/**
 * Une image n'est acceptée que si elle vient du stockage de CE snack (envoyée via l'admin).
 * Sinon un gérant pourrait glisser un lien externe (pixel espion, contenu tiers) dans le site public.
 */
export function isOwnImage(url: string | null | undefined, tenantId: string): boolean {
  if (url == null || url === '') return true;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return false;
  return url.startsWith(`${base.replace(/\/$/, '')}/storage/v1/object/public/tenant-assets/${tenantId}/`) && !url.includes('..');
}
