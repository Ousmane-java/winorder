import { loc } from '@/i18n/config';
import { cn } from '@/lib/utils';
import type { ProductRow, Report } from '@/lib/stats-report';
import { euro, ShareBar } from '@/components/admin/charts';
import { Card, EmptyState, Table, td, th } from '@/components/admin/ui';

function ProductTable({ rows, empty }: { rows: ProductRow[]; empty: string }) {
  if (rows.length === 0) return <div className="p-5"><EmptyState title={empty} /></div>;
  const max = Math.max(1, ...rows.map((r) => r.cents));
  return (
    <Table>
      <thead>
        <tr>
          <th className={th}>Produit</th>
          <th className={cn(th, 'text-right')}>Quantité</th>
          <th className={cn(th, 'text-right')}>Ventes</th>
          <th className={cn(th, 'w-32 max-sm:hidden')} aria-label="Part" />
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.key}>
            <td className={cn(td, 'font-semibold')}>{loc(p.name, 'fr')}</td>
            <td className={cn(td, 'text-right tabular-nums')}>{p.quantity}</td>
            <td className={cn(td, 'text-right font-bold tabular-nums')}>{euro(p.cents)}</td>
            <td className={cn(td, 'max-sm:hidden')}>
              <div className="h-2 rounded-full bg-ink/[0.07]">
                <div className="h-2 rounded-full bg-accent" style={{ width: Math.round((p.cents / max) * 100) + '%' }} />
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

/** Produits : les plus vendus (quantité et ventes), les moins vendus, ceux qui ne se vendent pas du tout, catégories, choix les plus pris. */
export function StatsProducts({ report }: { report: Report }) {
  const { products, categories, options } = report;
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Les plus vendus" description="Classés par nombre de ventes" padded={false}>
          <ProductTable rows={products.byQuantity} empty="Pas encore de ventes" />
        </Card>
        <Card title="Ceux qui rapportent le plus" description="Classés par chiffre de ventes, avant remises" padded={false}>
          <ProductTable rows={products.byRevenue} empty="Pas encore de ventes" />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Les moins vendus" description="Parmi les produits vendus sur la période" padded={false}>
          <ProductTable rows={products.flop} empty="Pas encore de ventes" />
        </Card>
        <Card title="Aucune vente" description="Produits disponibles qui n’ont pas été commandés sur la période">
          {products.neverSold.length === 0 ? (
            <p className="text-sm text-muted">Tous tes produits disponibles se sont vendus au moins une fois.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {products.neverSold.map((p, i) => (
                <li key={i} className="rounded-full border border-line bg-bg px-3 py-1 text-sm font-semibold">
                  {loc(p.name, 'fr')}
                  {p.categoryName && <span className="ml-1.5 font-normal text-muted">{loc(p.categoryName, 'fr')}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Catégories" description="Part des ventes, avant remises">
          {categories.length === 0 ? (
            <p className="text-sm text-muted">Pas encore de ventes.</p>
          ) : (
            <ShareBar items={categories.slice(0, 6).map((c) => ({ label: c.name ? loc(c.name, 'fr') : 'Autres', value: c.cents, display: euro(c.cents) }))} />
          )}
        </Card>
        <Card title="Les choix les plus pris" description="Sauces, viandes, extras… ceux que tes clients choisissent le plus" padded={false}>
          {options.length === 0 ? (
            <div className="p-5"><EmptyState title="Pas encore de choix" /></div>
          ) : (
            <ol className="divide-y divide-line">
              {options.map((o, i) => (
                <li key={i} className="flex items-center gap-3 px-5 py-2.5 text-[15px]">
                  <span className="min-w-0 flex-1 truncate font-semibold">{loc(o.name, 'fr')}</span>
                  <span className="shrink-0 text-sm text-muted">{loc(o.group, 'fr')}</span>
                  <span className="w-12 shrink-0 text-right font-bold tabular-nums">{o.quantity}×</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
