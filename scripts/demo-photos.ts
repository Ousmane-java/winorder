/**
 * Photos du snack de DÉMONSTRATION (base locale uniquement) : envoie scripts/demo-photos/ dans le stockage du snack
 * et les rattache aux produits, aux choix de menu et à la couverture. Sources et licences : demo-photos/CREDITS.md.
 * Appelé à la fin de `npm run seed` ; seul : npx tsx --env-file=.env.local scripts/demo-photos.ts
 */
import './local-only';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';

type Entry = { file: string; products: string[]; options: string[]; cover: boolean };

const DIR = path.join(process.cwd(), 'scripts', 'demo-photos');

export async function applyDemoPhotos(admin: SupabaseClient<Database>): Promise<number> {
  const { data: tenant, error } = await admin.from('tenants').select('id, theme').eq('slug', 'demo').eq('is_demo', true).single();
  if (error || !tenant) throw new Error(`restaurant de démo introuvable : ${error?.message}`);
  const manifest = JSON.parse(await readFile(path.join(DIR, 'manifest.json'), 'utf8')) as Entry[];

  for (const entry of manifest) {
    const key = `${tenant.id}/demo-${entry.file}`;
    const up = await admin.storage.from('tenant-assets').upload(key, await readFile(path.join(DIR, entry.file)), { contentType: 'image/jpeg', upsert: true, cacheControl: '3600' });
    if (up.error) throw new Error(`${entry.file} : ${up.error.message}`);
    const url = admin.storage.from('tenant-assets').getPublicUrl(key).data.publicUrl;

    for (const name of entry.products) {
      const res = await admin.from('products').update({ image_url: url }).eq('tenant_id', tenant.id).eq('name->>fr', name).select('id');
      if (res.error || res.data.length === 0) throw new Error(`produit « ${name} » introuvable`);
    }
    for (const name of entry.options) {
      const res = await admin.from('options').update({ image_url: url }).eq('tenant_id', tenant.id).eq('name->>fr', name);
      if (res.error) throw new Error(`choix « ${name} » : ${res.error.message}`);
    }
    if (entry.cover) {
      const theme = { ...(tenant.theme as Record<string, unknown>), heroImageUrl: url };
      const res = await admin.from('tenants').update({ theme: theme as never }).eq('id', tenant.id);
      if (res.error) throw new Error(`couverture : ${res.error.message}`);
    }
  }
  return manifest.length;
}

// lancement direct
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  if (!/^(https?:\/\/)(127\.0\.0\.1|localhost)/.test(url)) {
    console.error('Refus : ce script de démo ne tourne que sur une base locale.');
    process.exit(1);
  }
  const admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  applyDemoPhotos(admin)
    .then((n) => console.log(`${n} photos installées sur le restaurant de démo.`))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
