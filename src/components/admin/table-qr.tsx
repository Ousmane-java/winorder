import QRCode from 'qrcode';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { Card } from './ui';

/**
 * Un QR code par table : le client scanne, arrive sur le site du snack déjà en « sur place » avec SON numéro de table.
 * Affiché seulement si le snack a activé le numéro de table. À imprimer (une table par carte).
 */
export async function TableQr({ tenantId, slug, name, base }: { tenantId: string; slug: string; name: string; base: string }) {
  const { data } = await createSupabaseAdminClient().from('tenants').select('table_mode, table_count').eq('id', tenantId).maybeSingle();
  if (!data || data.table_mode === 'off' || data.table_count < 1) return null;
  const count = Math.min(99, data.table_count);
  const tables = Array.from({ length: count }, (_, i) => String(i + 1));
  const codes = await Promise.all(
    tables.map((n) =>
      QRCode.toString(`${base}/fr/${slug}?table=${encodeURIComponent(n)}`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' } }),
    ),
  );
  return (
    <div className="mt-6 print:mt-0">
      <Card title="QR codes par table" description={`Chaque QR ouvre ton site déjà en « sur place » avec le bon numéro de table (${count} tables). Réglé dans Réglages → Parcours de commande. Imprime cette page.`}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-3">
          {tables.map((n, i) => (
            <figure key={n} className="break-inside-avoid rounded-card border border-line bg-white p-3 text-center">
              <div className="mx-auto w-full max-w-40 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: codes[i]! }} />
              <figcaption className="mt-2">
                <span className="block text-2xl font-extrabold">Table {n}</span>
                <span className="block text-xs text-muted">{name}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </Card>
    </div>
  );
}
