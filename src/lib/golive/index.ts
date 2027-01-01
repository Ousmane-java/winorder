import 'server-only';
import { onlineProvider, paymentsMode } from '@/lib/payments/config';
import { GOLIVE_CHECKS } from './checks';
import type { Db, GoLiveCheck, GoLiveContext, GoLiveResult, GoLiveSummary } from './types';

export { GOLIVE_CHECKS } from './checks';
export type { GoLiveCheck, GoLiveContext, GoLiveLevel, GoLiveResult, GoLiveSummary } from './types';
export { GROUP_LABEL } from './types';

/**
 * Branche un contrôle supplémentaire (fiche légale, origine des viandes, domaine…) sans toucher aux autres :
 *   registerGoLiveCheck({ key: 'legal', label: 'Fiche légale', level: 'blocking', group: 'legal', run: (ctx) => ({ ok: …, detail: '…', href: '…' }) })
 * Une clé déjà présente est remplacée (on peut donc la rappeler sans crainte au rechargement du code).
 */
export function registerGoLiveCheck(check: GoLiveCheck): void {
  const i = GOLIVE_CHECKS.findIndex((c) => c.key === check.key);
  if (i >= 0) GOLIVE_CHECKS[i] = check;
  else GOLIVE_CHECKS.push(check);
}

/** Lit en une fois tout ce dont les contrôles ont besoin. */
export async function loadGoLiveContext(db: Db, tenantId: string): Promise<GoLiveContext | null> {
  const [tenant, products, options, categories, members, payments] = await Promise.all([
    db.from('tenants').select('*').eq('id', tenantId).maybeSingle(),
    db.from('products').select('id, category_id, price_cents, image_url, is_available, allergens, allergens_declared').eq('tenant_id', tenantId),
    db.from('options').select('image_url').eq('tenant_id', tenantId),
    db.from('categories').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('is_active', true),
    db.from('tenant_members').select('user_id').eq('tenant_id', tenantId).eq('role', 'manager'),
    db.from('tenant_payments').select('stripe_account_id, charges_enabled').eq('tenant_id', tenantId).maybeSingle(),
  ]);
  if (!tenant.data) return null;

  const managers: GoLiveContext['managers'] = [];
  for (const m of members.data ?? []) {
    const { data } = await db.auth.admin.getUserById(m.user_id);
    managers.push({ userId: m.user_id, email: data.user?.email ?? null, lastSignInAt: data.user?.last_sign_in_at ?? null });
  }

  return {
    db,
    tenant: tenant.data,
    products: products.data ?? [],
    options: options.data ?? [],
    activeCategories: categories.count ?? 0,
    managers,
    payments: payments.data ? { stripeAccountId: payments.data.stripe_account_id, chargesEnabled: Boolean(payments.data.charges_enabled) } : null,
    // un snack de démonstration sans Stripe encaisse « pour de faux » : ce n’est pas un problème à corriger
    paymentsMode: onlineProvider(Boolean(tenant.data.is_demo), Boolean(payments.data?.stripe_account_id && payments.data.charges_enabled)) === 'demo' ? 'demo' : paymentsMode(),
  };
}

/** Exécute un contrôle sans jamais laisser une erreur casser la page : un contrôle qui plante est signalé, pas ignoré. */
async function runOne(check: GoLiveCheck, ctx: GoLiveContext): Promise<GoLiveResult> {
  try {
    const out = await check.run(ctx);
    return { key: check.key, label: check.label, level: check.level, group: check.group, ok: out.ok, detail: out.detail, short: out.short, href: out.href ?? null };
  } catch (e) {
    console.error('go-live check failed', check.key, e instanceof Error ? e.message : e);
    return { key: check.key, label: check.label, level: check.level, group: check.group, ok: false, detail: 'Ce contrôle n’a pas pu être effectué : réessayez dans un instant.', href: null };
  }
}

/** Tous les contrôles du registre pour un snack. */
export async function runGoLiveChecks(db: Db, tenantId: string, checks: GoLiveCheck[] = GOLIVE_CHECKS): Promise<GoLiveResult[]> {
  const ctx = await loadGoLiveContext(db, tenantId);
  if (!ctx) return [];
  return Promise.all(checks.map((c) => runOne(c, ctx)));
}

export function summarizeGoLive(results: GoLiveResult[]): GoLiveSummary {
  const blockers = results.filter((r) => r.level === 'blocking' && !r.ok);
  const warnings = results.filter((r) => r.level === 'warning' && !r.ok);
  return { blockers, warnings, passed: results.filter((r) => r.ok).length, total: results.length, ready: blockers.length === 0 };
}
