import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { MenuImport } from '@/components/console/menu-import';
import { ago } from '@/components/console/ui';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Importer la carte' };

export default function ImportPage(props: PageProps<'/console/snacks/[slug]/import'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Import params={props.params} />
    </Suspense>
  );
}

async function Import({ params }: Pick<PageProps<'/console/snacks/[slug]/import'>, 'params'>) {
  await connection();
  const { slug } = await params;
  const admin = createSupabaseAdminClient();
  const { data: t } = await admin.from('tenants').select('id, name, status').eq('slug', slug).maybeSingle();
  if (!t) notFound();
  const [{ count }, imports] = await Promise.all([
    admin.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', t.id),
    admin.from('menu_imports').select('id, mode, file_name, products, groups, actor_email, created_at').eq('tenant_id', t.id).order('created_at', { ascending: false }).limit(5),
  ]);
  return (
    <>
      <Link href={`/console/snacks/${slug}`} className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        {t.name}
      </Link>
      <PageHeader title="Importer la carte" description="Depuis un fichier tableur (CSV) : catégories, produits, prix, allergènes, choix et règles. Rien n’est enregistré tant que tout le fichier n’est pas valide." />
      <MenuImport slug={slug} status={t.status} productCount={count ?? 0} />
      {(imports.data ?? []).length > 0 && (
        <Card title="Derniers imports" className="mt-6" padded={false}>
          <ul className="divide-y divide-line">
            {imports.data!.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-[14.5px]">
                <span className="font-semibold">{i.file_name ?? 'fichier'}</span>
                <span className="text-muted">{i.products} produit(s), {i.groups} groupe(s) · {i.mode === 'replace' ? 'carte remplacée' : 'ajout'}</span>
                <span className="ml-auto text-xs text-muted">{i.actor_email ?? '—'} · {ago(i.created_at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
