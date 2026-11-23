import { connection } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** Export complet des données d'un snack (configuration, carte, équipe, facturation) en JSON. Opérateur uniquement. */
export async function GET(_req: Request, ctx: RouteContext<'/console/snacks/[slug]/export'>) {
  await connection();
  const admin = createSupabaseAdminClient();
  const user = await getCurrentUser();
  if (!user) return new Response('Non autorisé', { status: 401 });
  const { data: op } = await admin.from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (!op) return new Response('Non autorisé', { status: 403 });

  const { slug } = await ctx.params;
  const { data: tenant } = await admin.from('tenants').select('*').eq('slug', slug).maybeSingle();
  if (!tenant) return new Response('Introuvable', { status: 404 });
  const id = tenant.id;
  const [categories, products, groups, options, links, members, billing, payments] = await Promise.all([
    admin.from('categories').select('*').eq('tenant_id', id),
    admin.from('products').select('*').eq('tenant_id', id),
    admin.from('option_groups').select('*').eq('tenant_id', id),
    admin.from('options').select('*').eq('tenant_id', id),
    admin.from('product_option_groups').select('*').eq('tenant_id', id),
    admin.from('tenant_members').select('user_id, role, created_at').eq('tenant_id', id),
    admin.from('tenant_billing').select('*').eq('tenant_id', id).maybeSingle(),
    admin.from('billing_payments').select('*').eq('tenant_id', id),
  ]);
  await audit({ actorId: user.id, actorEmail: user.email, tenantId: id, tenantSlug: slug, action: 'tenant.exported' });
  const body = JSON.stringify({ exportedAt: new Date().toISOString(), tenant, categories: categories.data, products: products.data, optionGroups: groups.data, options: options.data, links: links.data, members: members.data, billing: billing.data, billingPayments: payments.data }, null, 2);
  return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="winorder-${slug}.json"`, 'Cache-Control': 'no-store' } });
}
