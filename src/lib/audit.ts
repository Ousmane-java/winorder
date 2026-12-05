import 'server-only';
import type { Json } from '@/lib/supabase/database.types';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export type AuditEntry = {
  actorId?: string | null;
  actorEmail?: string | null;
  tenantId?: string | null;
  tenantSlug?: string | null;
  action: string;
  /** Empreinte HACHÉE de l'adresse du client (jamais l'adresse en clair : c'est une donnée personnelle). */
  ipHash?: string | null;
  details?: Record<string, unknown>;
};

/**
 * Journal d'activité : qui a fait quoi, sur quel snack, et quand.
 * N'interrompt JAMAIS l'action qu'il décrit : si l'écriture échoue, on le note dans les logs serveur et on continue.
 * Ne jamais y mettre de mot de passe, de clé ou de numéro de carte.
 */
export async function audit(entry: AuditEntry): Promise<void> {
  try {
    await createSupabaseAdminClient()
      .from('audit_log')
      .insert({
        actor_id: entry.actorId ?? null,
        actor_email: entry.actorEmail ?? null,
        tenant_id: entry.tenantId ?? null,
        tenant_slug: entry.tenantSlug ?? null,
        action: entry.action.slice(0, 80),
        ip_hash: entry.ipHash ?? null,
        details: (entry.details ?? {}) as unknown as NonNullable<Json>,
      });
  } catch (e) {
    console.error('audit failed', entry.action, e instanceof Error ? e.message : e);
  }
}

/** Raccourci quand on a déjà l'accès (utilisateur + snack) de la requête. */
export function auditAccess(
  access: { userId: string; email: string; tenant: { id: string; slug: string } },
  action: string,
  details?: Record<string, unknown>,
): Promise<void> {
  return audit({ actorId: access.userId, actorEmail: access.email, tenantId: access.tenant.id, tenantSlug: access.tenant.slug, action, details });
}
